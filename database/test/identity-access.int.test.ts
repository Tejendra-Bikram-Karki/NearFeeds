import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';

config({ path: ['../.env', '.env'], quiet: true });

/** Database rules that hold no matter which code writes to the tables. */
describe('identity, access and audit constraints', () => {
  let prisma: PrismaClient;
  const tag = randomUUID().slice(0, 8);

  beforeAll(() => {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required for integration tests');
    prisma = createPrismaClient({ connectionString: url });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({ where: { fullName: { startsWith: `test-${tag}` } } });
    await prisma.$disconnect();
  });

  it('seeds the system roles with their permissions', async () => {
    const roles = await prisma.role.findMany({
      where: { isSystem: true, organizationId: null },
      include: { _count: { select: { permissions: true } } },
    });
    expect(roles.filter((r) => r.scope === 'platform')).toHaveLength(8);
    expect(roles.filter((r) => r.scope === 'organization')).toHaveLength(7);
    const superAdmin = roles.find((r) => r.key === 'super_admin');
    expect(superAdmin?._count.permissions).toBeGreaterThan(20);
    const jobs = await prisma.sector.findUnique({ where: { slug: 'jobs' } });
    expect(jobs?.isActive).toBe(true);
  });

  it('requires an email or a phone, and phones in E.164', async () => {
    await expect(prisma.user.create({ data: { fullName: `test-${tag}-none` } })).rejects.toThrow(
      /users_email_or_phone_chk/,
    );
    await expect(
      prisma.user.create({ data: { fullName: `test-${tag}-bad`, phone: '9841234567' } }),
    ).rejects.toThrow(/users_phone_e164_chk/);
  });

  it('treats emails case-insensitively', async () => {
    await prisma.user.create({
      data: { fullName: `test-${tag}-a`, email: `Case-${tag}@Example.com` },
    });
    await expect(
      prisma.user.create({ data: { fullName: `test-${tag}-b`, email: `case-${tag}@example.com` } }),
    ).rejects.toThrow();
  });

  it('keeps disabled status and disabled_at together', async () => {
    await expect(
      prisma.user.create({
        data: { fullName: `test-${tag}-d`, email: `d-${tag}@example.com`, status: 'disabled' },
      }),
    ).rejects.toThrow(/users_disabled_chk/);
  });

  it('only accepts platform-scoped roles as platform role assignments', async () => {
    const user = await prisma.user.create({
      data: { fullName: `test-${tag}-r`, email: `r-${tag}@example.com` },
    });
    const viewer = await prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: 'viewer', organizationId: null },
    });
    await expect(
      prisma.platformUserRole.create({ data: { userId: user.id, roleId: viewer.id } }),
    ).rejects.toThrow(/platform/i);
  });

  it('allows one system role per scope and key', async () => {
    await expect(
      prisma.role.create({ data: { key: 'analyst', scope: 'platform', name: 'Dup' } }),
    ).rejects.toThrow();
  });

  it('keeps the audit log append-only', async () => {
    const entry = await prisma.auditLog.create({
      data: { action: 'test.event', metadata: { tag } },
    });
    await expect(
      prisma.auditLog.update({ where: { id: entry.id }, data: { action: 'tampered' } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.auditLog.delete({ where: { id: entry.id } })).rejects.toThrow(
      /append-only/,
    );
    await expect(prisma.$executeRawUnsafe('TRUNCATE ops.audit_logs')).rejects.toThrow(
      /append-only/,
    );
  });
});
