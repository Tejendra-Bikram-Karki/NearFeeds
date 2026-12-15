import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  ERROR_CODES,
  PLATFORM_PERMISSIONS as P,
  PLATFORM_ROLES,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import { ProblemException } from '../common/problem-details';
import type { RequestMeta } from '../common/request-context';
import { AuditService } from '../audit/audit.service';
import { AuthService } from '../identity/auth.service';
import { SessionService } from '../identity/session.service';
import { PRISMA } from '../infrastructure/database.module';
import type { PlatformAccess } from './access.service';

const notFound = () =>
  new ProblemException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'User not found.');

const USER_SUMMARY = {
  id: true,
  fullName: true,
  email: true,
  emailVerifiedAt: true,
  phone: true,
  phoneVerifiedAt: true,
  status: true,
  disabledAt: true,
  disabledReason: true,
  lastLoginAt: true,
  createdAt: true,
  platformRoles: { select: { role: { select: { key: true } } } },
} as const satisfies Prisma.UserSelect;

type UserSummaryRow = Prisma.UserGetPayload<{ select: typeof USER_SUMMARY }>;

function summarize({ platformRoles, ...user }: UserSummaryRow) {
  return { ...user, platformRoles: platformRoles.map((r) => r.role.key).sort() };
}

/** Platform administration of user accounts and platform roles. */
@Injectable()
export class AdminService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly sessions: SessionService,
    private readonly audit: AuditService,
    private readonly auth: AuthService,
  ) {}

  /** Keyset pagination on the time-ordered UUIDv7 id, newest first. */
  /**
   * Counts for the admin home page. Each group is returned only to holders of the
   * permission that reads it, so the page shows what the caller can act on.
   */
  async overview(access: PlatformAccess) {
    const can = (p: string) => access.permissions.has(p);
    const weekAgo = new Date(Date.now() - 7 * 86_400_000);
    const now = new Date();
    const [jobs, verification, organizations, users, applications, posts, sectors, listings] =
      await Promise.all([
        can(P.LISTINGS_READ)
          ? Promise.all([
              this.prisma.listing.count({
                where: { status: 'pending_approval', job: { isNot: null } },
              }),
              this.prisma.listing.count({
                where: { status: 'published', expiresAt: { gt: now }, job: { isNot: null } },
              }),
              this.prisma.listing.count({ where: { status: 'rejected', job: { isNot: null } } }),
            ]).then(([pending, live, declined]) => ({ pending, live, declined }))
          : null,
        can(P.VERIFICATION_READ)
          ? this.prisma.verificationRequest
              .count({ where: { status: 'pending' } })
              .then((pending) => ({ pending }))
          : null,
        can(P.ORGANIZATIONS_READ)
          ? Promise.all([
              this.prisma.organization.count({ where: { status: { not: 'closed' } } }),
              this.prisma.organization.count({ where: { verification: 'verified' } }),
              this.prisma.organization.count({ where: { status: 'suspended' } }),
            ]).then(([total, verified, suspended]) => ({ total, verified, suspended }))
          : null,
        can(P.USERS_READ)
          ? Promise.all([
              this.prisma.user.count(),
              this.prisma.user.count({ where: { createdAt: { gte: weekAgo } } }),
              this.prisma.user.count({ where: { status: 'disabled' } }),
              this.prisma.candidateProfile.count({ where: { headline: { not: null } } }),
            ]).then(([total, newThisWeek, disabled, profiles]) => ({
              total,
              newThisWeek,
              disabled,
              profiles,
            }))
          : null,
        can(P.LISTINGS_READ)
          ? Promise.all([
              this.prisma.application.count(),
              this.prisma.application.count({ where: { submittedAt: { gte: weekAgo } } }),
            ]).then(([total, thisWeek]) => ({ total, thisWeek }))
          : null,
        can(P.REPORTS_READ)
          ? Promise.all([
              this.prisma.post.count({ where: { reports: { some: { resolvedAt: null } } } }),
              this.prisma.walkReport
                .groupBy({ by: ['reportedUserId'], where: { status: 'open' } })
                .then((g) => g.length),
              this.prisma.reel.count({ where: { reports: { some: { status: 'open' } } } }),
              this.prisma.adCampaign.count({ where: { status: 'pending' } }),
            ]).then(([reported, walkers, reels, ads]) => ({ reported, walkers, reels, ads }))
          : null,
        can(P.TAXONOMY_READ)
          ? Promise.all([
              this.prisma.sector.count({ where: { isActive: true } }),
              this.prisma.sector.count(),
            ]).then(([active, total]) => ({ active, total }))
          : null,
        can(P.LISTINGS_READ)
          ? Promise.all([
              this.prisma.listing.count({
                where: { status: 'pending_approval', business: { isNot: null } },
              }),
              this.prisma.listing.count({
                where: { status: 'published', expiresAt: { gt: now }, business: { isNot: null } },
              }),
            ]).then(([pending, live]) => ({ pending, live }))
          : null,
      ]);
    return {
      roles: access.roles,
      jobs,
      verification,
      organizations,
      users,
      applications,
      posts,
      sectors,
      listings,
    };
  }

  async listUsers(query: {
    q?: string | undefined;
    status?: 'pending_verification' | 'active' | 'disabled' | undefined;
    limit: number;
    cursor?: string | undefined;
  }) {
    const where: Prisma.UserWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.q
        ? {
            OR: [
              { email: { contains: query.q, mode: 'insensitive' } },
              { phone: { contains: query.q } },
              { fullName: { contains: query.q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(query.cursor ? { id: { lt: query.cursor } } : {}),
    };
    const rows = await this.prisma.user.findMany({
      where,
      select: USER_SUMMARY,
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      data: page.map(summarize),
      meta: { nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null },
    };
  }

  async getUser(id: string) {
    const user = await this.prisma.user.findUnique({ where: { id }, select: USER_SUMMARY });
    if (!user) throw notFound();
    const [loginEvents, activeSessions] = await Promise.all([
      this.prisma.loginEvent.findMany({
        where: { userId: id },
        select: { outcome: true, ip: true, userAgent: true, occurredAt: true },
        orderBy: { occurredAt: 'desc' },
        take: 20,
      }),
      this.prisma.userSession.count({
        where: { userId: id, revokedAt: null, expiresAt: { gt: new Date() } },
      }),
    ]);
    const [profile, memberships, applications] = await Promise.all([
      this.prisma.candidateProfile.findUnique({
        where: { userId: id },
        select: {
          id: true,
          headline: true,
          visibility: true,
          isPaused: true,
          resumeDocumentId: true,
          updatedAt: true,
          location: { select: { municipality: true, district: true } },
          _count: { select: { skills: true, experiences: true } },
        },
      }),
      this.prisma.organizationMember.findMany({
        where: { userId: id, status: 'active' },
        select: {
          organization: { select: { id: true, name: true, slug: true, verification: true } },
          roles: { select: { role: { select: { name: true } } } },
        },
      }),
      this.prisma.application.count({ where: { userId: id } }),
    ]);
    return {
      ...summarize(user),
      activeSessions,
      recentLogins: loginEvents,
      profile: profile
        ? {
            id: profile.id,
            headline: profile.headline,
            visibility: profile.visibility,
            isPaused: profile.isPaused,
            hasResume: Boolean(profile.resumeDocumentId),
            area: profile.location
              ? [profile.location.municipality, profile.location.district]
                  .filter(Boolean)
                  .join(', ')
              : null,
            skills: profile._count.skills,
            experiences: profile._count.experiences,
            updatedAt: profile.updatedAt,
          }
        : null,
      organizations: memberships.map((m) => ({
        ...m.organization,
        roles: m.roles.map((r) => r.role.name),
      })),
      applications,
    };
  }

  private async targetRoles(userId: string): Promise<string[]> {
    const grants = await this.prisma.platformUserRole.findMany({
      where: { userId },
      select: { role: { select: { key: true } } },
    });
    return grants.map((g) => g.role.key);
  }

  /** Disables an account and signs it out everywhere at once (AT-17). */
  async disableUser(
    actor: { id: string; access: PlatformAccess },
    targetId: string,
    reason: string,
    meta: RequestMeta,
  ) {
    if (targetId === actor.id) {
      throw new ProblemException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.BAD_REQUEST,
        'You cannot disable your own account here.',
      );
    }
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw notFound();
    const roles = await this.targetRoles(targetId);
    if (
      roles.includes(PLATFORM_ROLES.SUPER_ADMIN) &&
      !actor.access.roles.includes(PLATFORM_ROLES.SUPER_ADMIN)
    ) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'Only a Super Admin can disable a Super Admin.',
      );
    }
    if (target.status === 'disabled') return this.getUser(targetId);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetId },
        data: { status: 'disabled', disabledAt: new Date(), disabledReason: reason },
      });
      const revoked = await this.sessions.revokeAll(targetId, 'account_disabled', { db: tx });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_USER_DISABLED,
          actorUserId: actor.id,
          targetType: 'user',
          targetId,
          metadata: { reason, previousStatus: target.status, sessionsRevoked: revoked },
        },
        meta,
        tx,
      );
    });
    return this.getUser(targetId);
  }

  async enableUser(actorId: string, targetId: string, meta: RequestMeta) {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw notFound();
    if (target.status !== 'disabled') return this.getUser(targetId);
    const verified = target.emailVerifiedAt !== null || target.phoneVerifiedAt !== null;
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: targetId },
        data: {
          status: verified ? 'active' : 'pending_verification',
          disabledAt: null,
          disabledReason: null,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_USER_ENABLED,
          actorUserId: actorId,
          targetType: 'user',
          targetId,
        },
        meta,
        tx,
      );
    });
    return this.getUser(targetId);
  }

  listPlatformRoles() {
    return this.prisma.role.findMany({
      where: { scope: 'platform', organizationId: null },
      select: {
        key: true,
        name: true,
        description: true,
        permissions: { select: { permissionKey: true }, orderBy: { permissionKey: 'asc' } },
      },
      orderBy: { name: 'asc' },
    });
  }

  /**
   * Grants a platform role. Granting Super Admin needs the actor's password
   * as the second confirmation the permission matrix asks for.
   */
  async grantRole(
    actorId: string,
    targetId: string,
    input: { roleKey: string; confirmPassword?: string | undefined },
    meta: RequestMeta,
  ) {
    const target = await this.prisma.user.findUnique({ where: { id: targetId } });
    if (!target) throw notFound();
    if (target.status !== 'active') {
      throw new ProblemException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'Only active, verified accounts can hold platform roles.',
      );
    }
    const role = await this.prisma.role.findFirst({
      where: { scope: 'platform', key: input.roleKey, organizationId: null },
    });
    if (!role) {
      throw new ProblemException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Role not found.');
    }
    if (role.key === PLATFORM_ROLES.SUPER_ADMIN) {
      if (!input.confirmPassword) {
        throw new ProblemException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          ERROR_CODES.VALIDATION_FAILED,
          'Confirm with your password to grant Super Admin.',
          [{ path: 'confirmPassword', message: 'Enter your password.' }],
        );
      }
      await this.auth.assertPassword(actorId, input.confirmPassword);
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.platformUserRole.findUnique({
        where: { userId_roleId: { userId: targetId, roleId: role.id } },
      });
      if (existing) return;
      await tx.platformUserRole.create({
        data: { userId: targetId, roleId: role.id, grantedBy: actorId },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_ROLE_GRANTED,
          actorUserId: actorId,
          targetType: 'user',
          targetId,
          metadata: { roleKey: role.key },
        },
        meta,
        tx,
      );
    });
    return this.getUser(targetId);
  }

  async revokeRole(actorId: string, targetId: string, roleKey: string, meta: RequestMeta) {
    const role = await this.prisma.role.findFirst({
      where: { scope: 'platform', key: roleKey, organizationId: null },
    });
    if (!role) {
      throw new ProblemException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Role not found.');
    }
    await this.prisma.$transaction(async (tx) => {
      if (role.key === PLATFORM_ROLES.SUPER_ADMIN) {
        // Serialize concurrent revocations so the last Super Admin always stays.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext('access.super_admin'))`;
        const holders = await tx.platformUserRole.count({ where: { roleId: role.id } });
        if (holders <= 1) {
          throw new ProblemException(
            HttpStatus.CONFLICT,
            ERROR_CODES.CONFLICT,
            'The platform needs at least one Super Admin.',
          );
        }
      }
      const removed = await tx.platformUserRole.deleteMany({
        where: { userId: targetId, roleId: role.id },
      });
      if (removed.count === 0) return;
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_ROLE_REVOKED,
          actorUserId: actorId,
          targetType: 'user',
          targetId,
          metadata: { roleKey: role.key },
        },
        meta,
        tx,
      );
    });
    return this.getUser(targetId);
  }

  async listAuditLogs(query: {
    action?: string | undefined;
    actorUserId?: string | undefined;
    targetId?: string | undefined;
    limit: number;
    cursor?: string | undefined;
  }) {
    const rows = await this.prisma.auditLog.findMany({
      where: {
        ...(query.action ? { action: query.action } : {}),
        ...(query.actorUserId ? { actorUserId: query.actorUserId } : {}),
        ...(query.targetId ? { targetId: query.targetId } : {}),
        ...(query.cursor ? { id: { lt: query.cursor } } : {}),
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      data: page,
      meta: { nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null },
    };
  }
}
