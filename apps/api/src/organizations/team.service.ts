import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  INVITATION_TTL_DAYS,
  ORGANIZATION_PERMISSIONS,
  type OrganizationPermission,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { AuditService } from '../audit/audit.service';
import { randomToken, sha256Hex } from '../common/crypto';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { AuthService } from '../identity/auth.service';
import { PRISMA } from '../infrastructure/database.module';
import { MailService } from '../infrastructure/messaging/mail.service';
import type { OrgAccess } from './org-access.service';

const ROLE_SELECT = {
  id: true,
  key: true,
  name: true,
  description: true,
  isSystem: true,
  organizationId: true,
  permissions: { select: { permissionKey: true }, orderBy: { permissionKey: 'asc' } },
} as const;

function shapeRole(r: {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  organizationId: string | null;
  permissions: { permissionKey: string }[];
}) {
  return {
    id: r.id,
    key: r.key,
    name: r.name,
    description: r.description,
    isSystem: r.isSystem,
    permissions: r.permissions.map((p) => p.permissionKey),
  };
}

/** Team members, invitations, organization roles and ownership. */
@Injectable()
export class TeamService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) private readonly config: ApiEnv,
    private readonly audit: AuditService,
    private readonly mail: MailService,
    private readonly auth: AuthService,
  ) {}

  /** System organization roles plus this organization's custom roles. */
  async listRoles(orgId: string) {
    const roles = await this.prisma.role.findMany({
      where: {
        scope: 'organization',
        OR: [{ organizationId: null }, { organizationId: orgId }],
      },
      select: ROLE_SELECT,
      orderBy: [{ isSystem: 'desc' }, { name: 'asc' }],
    });
    return roles.map(shapeRole);
  }

  /** A role this organization may assign. The owner role moves only by transfer. */
  private async assignableRole(orgId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({
      where: {
        id: roleId,
        scope: 'organization',
        OR: [{ organizationId: null }, { organizationId: orgId }],
      },
    });
    if (!role) throw notFound('Role not found.');
    if (role.key === 'owner') {
      throw forbidden('Ownership can only be transferred by the current owner.');
    }
    return role;
  }

  async listMembers(orgId: string) {
    const members = await this.prisma.organizationMember.findMany({
      where: { organizationId: orgId, status: 'active' },
      select: {
        id: true,
        title: true,
        joinedAt: true,
        user: { select: { id: true, fullName: true, email: true, phone: true } },
        roles: { select: { role: { select: { id: true, key: true, name: true } } } },
      },
      orderBy: { joinedAt: 'asc' },
    });
    return members.map((m) => ({ ...m, roles: m.roles.map((r) => r.role) }));
  }

  async invite(
    access: OrgAccess,
    actorId: string,
    input: { email: string; roleId: string },
    meta: RequestMeta,
  ) {
    const role = await this.assignableRole(access.organizationId, input.roleId);
    const existing = await this.prisma.organizationMember.findFirst({
      where: {
        organizationId: access.organizationId,
        status: 'active',
        user: { email: input.email },
      },
    });
    if (existing) throw conflict('That person is already a member.');

    const token = randomToken();
    const org = await this.prisma.organization.findUniqueOrThrow({
      where: { id: access.organizationId },
      select: { name: true },
    });
    const invitation = await this.prisma.$transaction(async (tx) => {
      // A new invitation replaces an open one for the same email.
      await tx.memberInvitation.updateMany({
        where: {
          organizationId: access.organizationId,
          email: input.email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });
      const created = await tx.memberInvitation.create({
        data: {
          organizationId: access.organizationId,
          email: input.email,
          roleId: role.id,
          tokenHash: sha256Hex(token),
          invitedById: actorId,
          expiresAt: new Date(Date.now() + INVITATION_TTL_DAYS * 86_400_000),
        },
        select: { id: true, email: true, expiresAt: true, createdAt: true },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_MEMBER_INVITED,
          actorUserId: actorId,
          organizationId: access.organizationId,
          targetType: 'invitation',
          targetId: created.id,
          metadata: { email: input.email, roleKey: role.key },
        },
        meta,
        tx,
      );
      return created;
    });

    const link = `${this.config.WEB_PUBLIC_URL.replace(/\/$/, '')}/invitations/${token}`;
    await this.mail.send({
      to: input.email,
      subject: `You're invited to join ${org.name} on NearFeeds`,
      text: `You have been invited to join ${org.name} on NearFeeds as ${role.name}.\n\nAccept the invitation: ${link}\n\nThe link expires in ${INVITATION_TTL_DAYS} days. If you were not expecting this, you can ignore it.`,
    });
    return { ...invitation, role: { id: role.id, key: role.key, name: role.name } };
  }

  listInvitations(orgId: string) {
    return this.prisma.memberInvitation.findMany({
      where: {
        organizationId: orgId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        email: true,
        expiresAt: true,
        createdAt: true,
        role: { select: { id: true, key: true, name: true } },
        invitedBy: { select: { fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  async revokeInvitation(orgId: string, invitationId: string, actorId: string, meta: RequestMeta) {
    const updated = await this.prisma.memberInvitation.updateMany({
      where: { id: invitationId, organizationId: orgId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (updated.count === 0) throw notFound('Invitation not found.');
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.ORG_INVITATION_REVOKED,
        actorUserId: actorId,
        organizationId: orgId,
        targetType: 'invitation',
        targetId: invitationId,
      },
      meta,
    );
  }

  private async openInvitation(token: string) {
    const invitation = await this.prisma.memberInvitation.findUnique({
      where: { tokenHash: sha256Hex(token) },
      select: {
        id: true,
        email: true,
        organizationId: true,
        roleId: true,
        expiresAt: true,
        acceptedAt: true,
        revokedAt: true,
        invitedById: true,
        organization: { select: { name: true, slug: true, status: true } },
        role: { select: { name: true, key: true } },
        invitedBy: { select: { fullName: true } },
      },
    });
    if (
      !invitation ||
      invitation.acceptedAt ||
      invitation.revokedAt ||
      invitation.expiresAt <= new Date() ||
      invitation.organization.status !== 'active'
    ) {
      throw notFound('This invitation is no longer valid. Ask for a new one.');
    }
    return invitation;
  }

  /** What the invitation page shows before the person accepts. */
  async previewInvitation(token: string) {
    const inv = await this.openInvitation(token);
    return {
      organization: { name: inv.organization.name, slug: inv.organization.slug },
      role: inv.role,
      invitedBy: inv.invitedBy.fullName,
      email: inv.email,
      expiresAt: inv.expiresAt,
    };
  }

  /** Accepting needs a signed-in account whose confirmed email matches the invitation. */
  async acceptInvitation(token: string, userId: string, meta: RequestMeta) {
    const inv = await this.openInvitation(token);
    const user = await this.prisma.user.findUniqueOrThrow({ where: { id: userId } });
    if (
      !user.email ||
      user.email.toLowerCase() !== inv.email.toLowerCase() ||
      !user.emailVerifiedAt
    ) {
      throw forbidden(
        `This invitation was sent to ${inv.email}. Log in with that email address (confirmed) to accept it.`,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const member = await tx.organizationMember.upsert({
        where: { organizationId_userId: { organizationId: inv.organizationId, userId } },
        create: { organizationId: inv.organizationId, userId },
        update: { status: 'active', removedAt: null, joinedAt: new Date() },
      });
      await tx.memberRole.deleteMany({ where: { memberId: member.id } });
      await tx.memberRole.create({
        data: {
          memberId: member.id,
          organizationId: inv.organizationId,
          roleId: inv.roleId,
          grantedBy: inv.invitedById,
        },
      });
      await tx.memberInvitation.update({
        where: { id: inv.id },
        data: { acceptedAt: new Date(), acceptedById: userId },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_MEMBER_JOINED,
          actorUserId: userId,
          organizationId: inv.organizationId,
          targetType: 'member',
          targetId: member.id,
          metadata: { invitationId: inv.id, roleKey: inv.role.key },
        },
        meta,
        tx,
      );
      return { organizationId: inv.organizationId, slug: inv.organization.slug };
    });
  }

  private async memberOf(orgId: string, memberId: string) {
    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_id: { organizationId: orgId, id: memberId } },
      include: { roles: { include: { role: true } } },
    });
    if (!member || member.status !== 'active') throw notFound('Member not found.');
    return { ...member, isOwner: member.roles.some((r) => r.role.key === 'owner') };
  }

  async setMemberRoles(
    access: OrgAccess,
    actorId: string,
    memberId: string,
    roleIds: string[],
    meta: RequestMeta,
  ) {
    const member = await this.memberOf(access.organizationId, memberId);
    if (member.isOwner) throw forbidden("The owner's role changes only by transferring ownership.");
    const roles = await Promise.all(
      [...new Set(roleIds)].map((id) => this.assignableRole(access.organizationId, id)),
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.memberRole.deleteMany({ where: { memberId } });
      await tx.memberRole.createMany({
        data: roles.map((r) => ({
          memberId,
          organizationId: access.organizationId,
          roleId: r.id,
          grantedBy: actorId,
        })),
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_MEMBER_ROLES_CHANGED,
          actorUserId: actorId,
          organizationId: access.organizationId,
          targetType: 'member',
          targetId: memberId,
          metadata: {
            from: member.roles.map((r) => r.role.key),
            to: roles.map((r) => r.key),
          },
        },
        meta,
        tx,
      );
    });
    return (await this.listMembers(access.organizationId)).find((m) => m.id === memberId);
  }

  /** Removes a member, or lets a member leave. The owner must transfer first. */
  async removeMember(access: OrgAccess, actorId: string, memberId: string, meta: RequestMeta) {
    const member = await this.memberOf(access.organizationId, memberId);
    const leaving = member.id === access.memberId;
    if (!leaving && !access.permissions.has(ORGANIZATION_PERMISSIONS.MEMBERS_MANAGE)) {
      throw forbidden('Your role in this organization does not allow this.');
    }
    if (member.isOwner) {
      throw forbidden('Transfer ownership to someone else before the owner leaves.');
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.memberRole.deleteMany({ where: { memberId } });
      await tx.organizationMember.update({
        where: { id: memberId },
        data: { status: 'removed', removedAt: new Date() },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_MEMBER_REMOVED,
          actorUserId: actorId,
          organizationId: access.organizationId,
          targetType: 'member',
          targetId: memberId,
          metadata: { left: leaving },
        },
        meta,
        tx,
      );
    });
  }

  async createRole(
    orgId: string,
    actorId: string,
    input: { name: string; description?: string | undefined; permissions: string[] },
    meta: RequestMeta,
  ) {
    const key = `custom_${Date.now().toString(36)}`;
    const role = await this.prisma.$transaction(async (tx) => {
      const created = await tx.role.create({
        data: {
          key,
          scope: 'organization',
          organizationId: orgId,
          name: input.name,
          description: input.description ?? null,
          isSystem: false,
          permissions: {
            create: [...new Set(input.permissions)].map((permissionKey) => ({ permissionKey })),
          },
        },
        select: ROLE_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_ROLE_CREATED,
          actorUserId: actorId,
          organizationId: orgId,
          targetType: 'role',
          targetId: created.id,
          metadata: { name: input.name, permissions: input.permissions },
        },
        meta,
        tx,
      );
      return created;
    });
    return shapeRole(role);
  }

  private async customRole(orgId: string, roleId: string) {
    const role = await this.prisma.role.findFirst({ where: { id: roleId, organizationId: orgId } });
    if (!role) throw notFound('Custom role not found. System roles cannot be changed.');
    return role;
  }

  async updateRole(
    orgId: string,
    roleId: string,
    actorId: string,
    input: {
      name?: string | undefined;
      description?: string | undefined;
      permissions?: string[] | undefined;
    },
    meta: RequestMeta,
  ) {
    await this.customRole(orgId, roleId);
    const role = await this.prisma.$transaction(async (tx) => {
      if (input.permissions) {
        await tx.rolePermission.deleteMany({ where: { roleId } });
        await tx.rolePermission.createMany({
          data: [...new Set(input.permissions)].map((permissionKey) => ({ roleId, permissionKey })),
        });
      }
      const updated = await tx.role.update({
        where: { id: roleId },
        data: {
          ...(input.name ? { name: input.name } : {}),
          ...(input.description !== undefined ? { description: input.description } : {}),
        },
        select: ROLE_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_ROLE_UPDATED,
          actorUserId: actorId,
          organizationId: orgId,
          targetType: 'role',
          targetId: roleId,
          metadata: { fields: Object.keys(input) },
        },
        meta,
        tx,
      );
      return updated;
    });
    return shapeRole(role);
  }

  async deleteRole(orgId: string, roleId: string, actorId: string, meta: RequestMeta) {
    await this.customRole(orgId, roleId);
    const inUse = await this.prisma.memberRole.count({ where: { roleId } });
    if (inUse > 0) throw conflict('Move members off this role before deleting it.');
    await this.prisma.$transaction(async (tx) => {
      await tx.memberInvitation.updateMany({
        where: { roleId, acceptedAt: null, revokedAt: null },
        data: { revokedAt: new Date() },
      });
      await tx.role.delete({ where: { id: roleId } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_ROLE_DELETED,
          actorUserId: actorId,
          organizationId: orgId,
          targetType: 'role',
          targetId: roleId,
        },
        meta,
        tx,
      );
    });
  }

  /** The owner hands the organization to another member and becomes an Org Admin. */
  async transferOwnership(
    access: OrgAccess,
    actorId: string,
    input: { memberId: string; password: string },
    meta: RequestMeta,
  ) {
    if (!access.isOwner) throw forbidden('Only the owner can transfer ownership.');
    if (input.memberId === access.memberId) throw badRequest('You already own this organization.');
    await this.auth.assertPassword(actorId, input.password);
    const target = await this.memberOf(access.organizationId, input.memberId);
    const [owner, admin] = await Promise.all(
      (['owner', 'org_admin'] as const).map((key) =>
        this.prisma.role.findFirstOrThrow({
          where: { scope: 'organization', key, organizationId: null },
        }),
      ),
    );
    await this.prisma.$transaction(async (tx) => {
      await tx.memberRole.deleteMany({ where: { memberId: { in: [target.id, access.memberId] } } });
      await tx.memberRole.createMany({
        data: [
          {
            memberId: target.id,
            organizationId: access.organizationId,
            roleId: owner!.id,
            grantedBy: actorId,
          },
          {
            memberId: access.memberId,
            organizationId: access.organizationId,
            roleId: admin!.id,
            grantedBy: actorId,
          },
        ],
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_OWNERSHIP_TRANSFERRED,
          actorUserId: actorId,
          organizationId: access.organizationId,
          targetType: 'member',
          targetId: target.id,
          metadata: { fromMemberId: access.memberId },
        },
        meta,
        tx,
      );
    });
  }

  /** Permissions an organization role may hold (for the custom role editor). */
  permissionCatalogue(): OrganizationPermission[] {
    return Object.values(ORGANIZATION_PERMISSIONS).filter(
      (p) => p !== ORGANIZATION_PERMISSIONS.OWNERSHIP_TRANSFER,
    );
  }
}
