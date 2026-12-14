import {
  ORGANIZATION_ROLE_DEFINITIONS,
  PERMISSION_DESCRIPTIONS,
  type Permission,
  PLATFORM_ROLE_DEFINITIONS,
} from '@nearfeeds/constants';
import type { PrismaClient } from '../src/client';

/**
 * Syncs the permission catalogue and system roles from @nearfeeds/constants.
 * System roles always match the code: permissions added in code are granted
 * and permissions removed in code are taken away. Custom roles are untouched.
 */
export async function seedAccess(
  prisma: PrismaClient,
): Promise<{ permissions: number; roles: number }> {
  const permissions = Object.entries(PERMISSION_DESCRIPTIONS) as [Permission, string][];
  for (const [key, description] of permissions) {
    const scope = key.startsWith('platform.') ? 'platform' : 'organization';
    await prisma.permission.upsert({
      where: { key },
      create: { key, scope, description },
      update: { scope, description },
    });
  }

  const definitions = [
    ...PLATFORM_ROLE_DEFINITIONS.map((r) => ({ ...r, scope: 'platform' as const })),
    ...ORGANIZATION_ROLE_DEFINITIONS.map((r) => ({ ...r, scope: 'organization' as const })),
  ];

  for (const def of definitions) {
    await prisma.$transaction(async (tx) => {
      const existing = await tx.role.findFirst({
        where: { scope: def.scope, key: def.key, organizationId: null },
      });
      const role = existing
        ? await tx.role.update({
            where: { id: existing.id },
            data: { name: def.name, description: def.description, isSystem: true },
          })
        : await tx.role.create({
            data: {
              key: def.key,
              scope: def.scope,
              name: def.name,
              description: def.description,
              isSystem: true,
            },
          });
      await tx.rolePermission.deleteMany({
        where: { roleId: role.id, permissionKey: { notIn: [...def.permissions] } },
      });
      await tx.rolePermission.createMany({
        data: def.permissions.map((permissionKey) => ({ roleId: role.id, permissionKey })),
        skipDuplicates: true,
      });
    });
  }

  // Drop catalogue entries that code no longer defines (cascades to roles).
  await prisma.permission.deleteMany({
    where: { key: { notIn: permissions.map(([key]) => key) } },
  });

  return { permissions: permissions.length, roles: definitions.length };
}

/**
 * Grants Super Admin to an existing, active account. Used once to bootstrap
 * the first administrator (SEED_SUPER_ADMIN_EMAIL); later grants go through
 * the admin API, which is audited.
 */
export async function grantSuperAdmin(prisma: PrismaClient, email: string): Promise<boolean> {
  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) return false;
  const role = await prisma.role.findFirstOrThrow({
    where: { scope: 'platform', key: 'super_admin', organizationId: null },
  });
  await prisma.$transaction([
    prisma.platformUserRole.upsert({
      where: { userId_roleId: { userId: user.id, roleId: role.id } },
      create: { userId: user.id, roleId: role.id },
      update: {},
    }),
    prisma.auditLog.create({
      data: {
        action: 'admin.role_granted',
        targetType: 'user',
        targetId: user.id,
        metadata: { roleKey: 'super_admin', via: 'seed' },
      },
    }),
  ]);
  return true;
}
