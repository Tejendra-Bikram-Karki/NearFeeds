import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';

config({ path: ['../.env', '.env'], quiet: true });

/** Organization and talent rules enforced by the database itself. */
describe('organization and talent constraints', () => {
  let prisma: PrismaClient;
  const tag = randomUUID().slice(0, 8);
  let userId: string;
  let orgId: string;
  let otherOrgId: string;

  async function location(): Promise<string> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO geo.locations (point, source)
      VALUES (ST_SetSRID(ST_MakePoint(85.324, 27.7172), 4326)::geography, 'manual')
      RETURNING id`;
    return rows[0]!.id;
  }

  beforeAll(async () => {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required for integration tests');
    prisma = createPrismaClient({ connectionString: url });
    const user = await prisma.user.create({
      data: { fullName: `test-${tag}-owner`, email: `org-${tag}@example.com` },
    });
    userId = user.id;
    const org = await prisma.organization.create({
      data: { slug: `test-${tag}`, name: 'Test org', createdById: userId },
    });
    orgId = org.id;
    const other = await prisma.organization.create({
      data: { slug: `test-${tag}-other`, name: 'Other org', createdById: userId },
    });
    otherOrgId = other.id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { slug: { startsWith: `test-${tag}` } } });
    await prisma.user.deleteMany({ where: { fullName: { startsWith: `test-${tag}` } } });
    await prisma.$disconnect();
  });

  it('rejects slugs that are not lowercase words joined by hyphens', async () => {
    await expect(
      prisma.organization.create({
        data: { slug: `Bad Slug ${tag}`, name: 'Bad', createdById: userId },
      }),
    ).rejects.toThrow(/organizations_slug_chk/);
  });

  it('allows only one head office per organization', async () => {
    await prisma.branch.create({
      data: {
        organizationId: orgId,
        name: 'HQ',
        locationId: await location(),
        isHeadquarters: true,
      },
    });
    await expect(
      prisma.branch.create({
        data: {
          organizationId: orgId,
          name: 'HQ 2',
          locationId: await location(),
          isHeadquarters: true,
        },
      }),
    ).rejects.toThrow();
    await prisma.branch.create({
      data: { organizationId: orgId, name: 'Outlet', locationId: await location() },
    });
  });

  it('only lets a member hold organization roles of their own organization', async () => {
    const member = await prisma.organizationMember.create({
      data: { organizationId: orgId, userId },
    });
    const platformRole = await prisma.role.findFirstOrThrow({
      where: { scope: 'platform', key: 'super_admin' },
    });
    await expect(
      prisma.memberRole.create({
        data: { memberId: member.id, organizationId: orgId, roleId: platformRole.id },
      }),
    ).rejects.toThrow(/not available/);

    const foreign = await prisma.role.create({
      data: {
        key: `custom-${tag}`,
        scope: 'organization',
        name: 'Other org role',
        organizationId: otherOrgId,
        isSystem: false,
      },
    });
    await expect(
      prisma.memberRole.create({
        data: { memberId: member.id, organizationId: orgId, roleId: foreign.id },
      }),
    ).rejects.toThrow(/not available/);

    const viewer = await prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: 'viewer', organizationId: null },
    });
    await prisma.memberRole.create({
      data: { memberId: member.id, organizationId: orgId, roleId: viewer.id },
    });
  });

  it('ties verification documents to an organization and resumes to none', async () => {
    const base = {
      ownerUserId: userId,
      fileName: 'x.pdf',
      contentType: 'application/pdf',
      sizeBytes: 10,
    };
    await expect(
      prisma.document.create({
        data: { ...base, kind: 'verification', storageKey: `test/${tag}/a` },
      }),
    ).rejects.toThrow(/documents_org_kind_chk/);
    await expect(
      prisma.document.create({
        data: { ...base, kind: 'resume', organizationId: orgId, storageKey: `test/${tag}/b` },
      }),
    ).rejects.toThrow(/documents_org_kind_chk/);
    await expect(
      prisma.document.create({
        data: { ...base, sizeBytes: 0, kind: 'resume', storageKey: `test/${tag}/c` },
      }),
    ).rejects.toThrow(/documents_size_chk/);
  });

  it('keeps candidate salary expectations and radius sane', async () => {
    await expect(
      prisma.candidateProfile.create({
        data: { userId, expectedSalaryMin: 50_000, expectedSalaryMax: 20_000 },
      }),
    ).rejects.toThrow(/candidate_profiles_salary_chk/);
    await expect(
      prisma.candidateProfile.create({ data: { userId, preferredRadiusKm: 500 } }),
    ).rejects.toThrow(/candidate_profiles_radius_chk/);
  });
});
