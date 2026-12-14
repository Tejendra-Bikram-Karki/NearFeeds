import { Inject, Injectable } from '@nestjs/common';
import type { OrganizationPermission } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';

export interface OrgAccess {
  organizationId: string;
  organizationStatus: 'active' | 'suspended' | 'closed';
  memberId: string;
  roles: { id: string; key: string; name: string }[];
  permissions: Set<OrganizationPermission>;
  isOwner: boolean;
}

/** Resolves a user's membership, roles and permissions in one organization. */
@Injectable()
export class OrgAccessService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async resolve(userId: string, organizationId: string): Promise<OrgAccess | null> {
    const member = await this.prisma.organizationMember.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      select: {
        id: true,
        status: true,
        organization: { select: { status: true } },
        roles: {
          select: {
            role: {
              select: {
                id: true,
                key: true,
                name: true,
                permissions: { select: { permissionKey: true } },
              },
            },
          },
        },
      },
    });
    if (!member || member.status !== 'active' || member.organization.status === 'closed') {
      return null;
    }
    const roles = member.roles.map((r) => r.role);
    return {
      organizationId,
      organizationStatus: member.organization.status,
      memberId: member.id,
      roles: roles.map(({ id, key, name }) => ({ id, key, name })),
      permissions: new Set(
        roles.flatMap((r) => r.permissions.map((p) => p.permissionKey as OrganizationPermission)),
      ),
      isOwner: roles.some((r) => r.key === 'owner'),
    };
  }
}
