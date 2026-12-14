import { Inject, Injectable } from '@nestjs/common';
import type { PrismaClient } from '@nearfeeds/database';
import { PRISMA } from '../infrastructure/database.module';

export interface PlatformAccess {
  roles: string[];
  permissions: Set<string>;
}

/** Resolves platform roles and permissions. Organization roles arrive in M3. */
@Injectable()
export class AccessService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async platformAccess(userId: string): Promise<PlatformAccess> {
    const grants = await this.prisma.platformUserRole.findMany({
      where: { userId },
      select: {
        role: { select: { key: true, permissions: { select: { permissionKey: true } } } },
      },
    });
    return {
      roles: grants.map((g) => g.role.key).sort(),
      permissions: new Set(grants.flatMap((g) => g.role.permissions.map((p) => p.permissionKey))),
    };
  }
}
