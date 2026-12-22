import { Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  MAX_BRANCHES_PER_ORGANIZATION,
  MAX_ORGANIZATIONS_PER_USER,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type { LocationInput } from '@nearfeeds/validation';
import { AuditService } from '../audit/audit.service';
import { badRequest, conflict, notFound } from '../common/errors';
import type { RequestMeta } from '../common/request-context';
import { LOCATION_SUMMARY_SELECT, LocationService } from '../geo/location.service';
import { PRISMA } from '../infrastructure/database.module';

export const ORGANIZATION_SELECT = {
  id: true,
  slug: true,
  name: true,
  legalName: true,
  type: true,
  industry: true,
  size: true,
  description: true,
  website: true,
  email: true,
  phone: true,
  panNumber: true,
  registrationNumber: true,
  foundedYear: true,
  status: true,
  statusReason: true,
  verification: true,
  verifiedAt: true,
  aiReviewEnabled: true,
  createdAt: true,
  updatedAt: true,
} as const satisfies Prisma.OrganizationSelect;

const BRANCH_SELECT = {
  id: true,
  name: true,
  phone: true,
  email: true,
  isHeadquarters: true,
  isActive: true,
  createdAt: true,
  location: { select: LOCATION_SUMMARY_SELECT },
} as const satisfies Prisma.BranchSelect;

/** Fields whose change voids a Business Verified badge. */
const VERIFIED_FIELDS = ['name', 'legalName', 'panNumber', 'registrationNumber'] as const;

export function slugify(name: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/g, '');
  return base.length >= 3 ? base : `org-${base || 'new'}`.slice(0, 50);
}

type OrgInput = Omit<Prisma.OrganizationUncheckedCreateInput, 'id' | 'createdById' | 'slug'>;

@Injectable()
export class OrganizationsService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly locations: LocationService,
    private readonly audit: AuditService,
  ) {}

  private async uniqueSlug(wanted: string | undefined, name: string): Promise<string> {
    if (wanted) {
      const taken = await this.prisma.organization.findUnique({ where: { slug: wanted } });
      if (taken) throw conflict('That web address is taken. Try another.');
      return wanted;
    }
    const base = slugify(name);
    for (let i = 0; i < 20; i += 1) {
      const candidate = i === 0 ? base : `${base}-${i + 1}`;
      const taken = await this.prisma.organization.findUnique({ where: { slug: candidate } });
      if (!taken) return candidate;
    }
    return `${base}-${Date.now().toString(36)}`;
  }

  async create(userId: string, input: OrgInput & { slug?: string | undefined }, meta: RequestMeta) {
    const owned = await this.prisma.organizationMember.count({
      where: { userId, status: 'active', organization: { status: { not: 'closed' } } },
    });
    if (owned >= MAX_ORGANIZATIONS_PER_USER) {
      throw conflict(`You can belong to at most ${MAX_ORGANIZATIONS_PER_USER} organizations.`);
    }
    const { slug: wanted, ...data } = input;
    const slug = await this.uniqueSlug(wanted, data.name);
    const ownerRole = await this.prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: 'owner', organizationId: null },
    });

    return this.prisma.$transaction(async (tx) => {
      const org = await tx.organization.create({
        data: { ...data, slug, createdById: userId },
        select: ORGANIZATION_SELECT,
      });
      await tx.user.update({ where: { id: userId }, data: { employerMode: true } });
      const member = await tx.organizationMember.create({
        data: { organizationId: org.id, userId },
      });
      await tx.memberRole.create({
        data: {
          memberId: member.id,
          organizationId: org.id,
          roleId: ownerRole.id,
          grantedBy: userId,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_CREATED,
          actorUserId: userId,
          organizationId: org.id,
          targetType: 'organization',
          targetId: org.id,
          metadata: { name: org.name, slug },
        },
        meta,
        tx,
      );
      return org;
    });
  }

  /** Organizations the user is an active member of, with their roles. */
  async listMine(userId: string) {
    const memberships = await this.prisma.organizationMember.findMany({
      where: { userId, status: 'active', organization: { status: { not: 'closed' } } },
      select: {
        id: true,
        joinedAt: true,
        organization: {
          select: { id: true, slug: true, name: true, status: true, verification: true },
        },
        roles: { select: { role: { select: { key: true, name: true } } } },
      },
      orderBy: { joinedAt: 'asc' },
    });
    return memberships.map((m) => ({
      ...m.organization,
      memberId: m.id,
      joinedAt: m.joinedAt,
      roles: m.roles.map((r) => r.role),
    }));
  }

  async get(orgId: string) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: {
        ...ORGANIZATION_SELECT,
        _count: { select: { branches: true, members: { where: { status: 'active' } } } },
      },
    });
    if (!org) throw notFound('Organization not found.');
    const { _count, ...rest } = org;
    return { ...rest, branchCount: _count.branches, memberCount: _count.members };
  }

  /** What anyone can see: no contact numbers, PAN or registration details. */
  async getPublic(slug: string) {
    const org = await this.prisma.organization.findUnique({
      where: { slug },
      select: {
        id: true,
        slug: true,
        name: true,
        type: true,
        industry: true,
        size: true,
        description: true,
        website: true,
        foundedYear: true,
        status: true,
        verification: true,
        branches: {
          where: { isActive: true },
          select: {
            id: true,
            name: true,
            isHeadquarters: true,
            location: {
              select: { municipality: true, district: true, province: true, countryCode: true },
            },
          },
          orderBy: [{ isHeadquarters: 'desc' }, { name: 'asc' }],
        },
      },
    });
    if (!org || org.status !== 'active') throw notFound('Organization not found.');
    const { status: _s, ...rest } = org;
    return rest;
  }

  async update(orgId: string, userId: string, input: Partial<OrgInput>, meta: RequestMeta) {
    const current = await this.prisma.organization.findUniqueOrThrow({ where: { id: orgId } });
    const changed = Object.entries(input).filter(
      ([k, v]) => v !== undefined && (current as Record<string, unknown>)[k] !== v,
    );
    if (changed.length === 0) return this.get(orgId);
    const voidsBadge =
      current.verification === 'verified' &&
      changed.some(([k]) => (VERIFIED_FIELDS as readonly string[]).includes(k));

    await this.prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id: orgId },
        data: {
          ...input,
          ...(voidsBadge ? { verification: 'unverified', verifiedAt: null } : {}),
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_UPDATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'organization',
          targetId: orgId,
          metadata: { fields: changed.map(([k]) => k), verificationReset: voidsBadge },
        },
        meta,
        tx,
      );
    });
    return this.get(orgId);
  }

  listBranches(orgId: string) {
    return this.prisma.branch.findMany({
      where: { organizationId: orgId },
      select: BRANCH_SELECT,
      orderBy: [{ isHeadquarters: 'desc' }, { name: 'asc' }],
    });
  }

  async createBranch(
    orgId: string,
    userId: string,
    input: {
      name: string;
      location: LocationInput;
      phone?: string | undefined;
      email?: string | undefined;
      isHeadquarters: boolean;
      isActive: boolean;
    },
    meta: RequestMeta,
  ) {
    const count = await this.prisma.branch.count({ where: { organizationId: orgId } });
    if (count >= MAX_BRANCHES_PER_ORGANIZATION) {
      throw badRequest(
        `An organization can have at most ${MAX_BRANCHES_PER_ORGANIZATION} branches.`,
      );
    }
    // The first branch is the headquarters unless said otherwise.
    const isHeadquarters = input.isHeadquarters || count === 0;
    return this.prisma.$transaction(async (tx) => {
      const locationId = await this.locations.create(input.location, { snap: false }, tx);
      if (isHeadquarters) {
        await tx.branch.updateMany({
          where: { organizationId: orgId, isHeadquarters: true },
          data: { isHeadquarters: false },
        });
      }
      const branch = await tx.branch.create({
        data: {
          organizationId: orgId,
          name: input.name,
          locationId,
          phone: input.phone ?? null,
          email: input.email ?? null,
          isHeadquarters,
          isActive: input.isActive,
        },
        select: BRANCH_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_BRANCH_CREATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'branch',
          targetId: branch.id,
        },
        meta,
        tx,
      );
      return branch;
    });
  }

  async updateBranch(
    orgId: string,
    branchId: string,
    userId: string,
    input: {
      name?: string | undefined;
      location?: LocationInput | undefined;
      phone?: string | undefined;
      email?: string | undefined;
      isHeadquarters?: boolean | undefined;
      isActive?: boolean | undefined;
    },
    meta: RequestMeta,
  ) {
    const branch = await this.prisma.branch.findUnique({
      where: { organizationId_id: { organizationId: orgId, id: branchId } },
    });
    if (!branch) throw notFound('Branch not found.');
    return this.prisma.$transaction(async (tx) => {
      let locationId = branch.locationId;
      if (input.location) {
        locationId = await this.locations.create(input.location, { snap: false }, tx);
      }
      if (input.isHeadquarters) {
        await tx.branch.updateMany({
          where: { organizationId: orgId, isHeadquarters: true, id: { not: branchId } },
          data: { isHeadquarters: false },
        });
      }
      const { location: _l, ...rest } = input;
      const updated = await tx.branch.update({
        where: { id: branchId },
        data: { ...rest, locationId },
        select: BRANCH_SELECT,
      });
      if (locationId !== branch.locationId) await this.locations.remove(branch.locationId, tx);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_BRANCH_UPDATED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'branch',
          targetId: branchId,
          metadata: { fields: Object.keys(input) },
        },
        meta,
        tx,
      );
      return updated;
    });
  }

  async deleteBranch(orgId: string, branchId: string, userId: string, meta: RequestMeta) {
    const branch = await this.prisma.branch.findUnique({
      where: { organizationId_id: { organizationId: orgId, id: branchId } },
    });
    if (!branch) throw notFound('Branch not found.');
    const posts = await this.prisma.listing.count({ where: { organizationId: orgId, branchId } });
    if (posts > 0) {
      throw conflict(
        `${branch.name} still has ${posts} ${posts === 1 ? 'job or listing' : 'jobs or listings'}. Move them to another branch first, or deactivate this one instead.`,
      );
    }
    await this.prisma.$transaction(async (tx) => {
      await tx.branch.delete({ where: { id: branchId } });
      await this.locations.remove(branch.locationId, tx);
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ORG_BRANCH_DELETED,
          actorUserId: userId,
          organizationId: orgId,
          targetType: 'branch',
          targetId: branchId,
          metadata: { name: branch.name },
        },
        meta,
        tx,
      );
    });
  }
}
