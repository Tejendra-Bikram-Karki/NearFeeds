import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';

config({ path: ['../.env', '.env'], quiet: true });

/** Application rules enforced by the database itself. */
describe('application constraints', () => {
  let prisma: PrismaClient;
  const tag = randomUUID().slice(0, 8);
  let userId: string;
  let orgId: string;
  let otherOrgId: string;
  let listingId: string;
  let profileId: string;

  beforeAll(async () => {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required for integration tests');
    prisma = createPrismaClient({ connectionString: url });
    const sectorId = (await prisma.sector.findUniqueOrThrow({ where: { slug: 'jobs' } })).id;
    userId = (
      await prisma.user.create({
        data: { fullName: `test-${tag}-seeker`, email: `apply-${tag}@example.com` },
      })
    ).id;
    profileId = (await prisma.candidateProfile.create({ data: { userId } })).id;
    orgId = (
      await prisma.organization.create({
        data: { slug: `test-${tag}`, name: 'Test org', createdById: userId },
      })
    ).id;
    otherOrgId = (
      await prisma.organization.create({
        data: { slug: `test-${tag}-other`, name: 'Other org', createdById: userId },
      })
    ).id;
    listingId = (
      await prisma.listing.create({
        data: {
          sectorId,
          organizationId: orgId,
          createdById: userId,
          title: 'Cashier',
          description: 'Handle the till and help customers at the counter.',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { slug: { startsWith: `test-${tag}` } } });
    await prisma.user.deleteMany({ where: { fullName: { startsWith: `test-${tag}` } } });
    await prisma.$disconnect();
  });

  const application = (extra: object = {}) =>
    prisma.application.create({
      data: {
        organizationId: orgId,
        listingId,
        candidateProfileId: profileId,
        userId,
        profileSnapshot: {},
        ...extra,
      },
    });

  it('ties an application to a listing of the same organization', async () => {
    await expect(application({ organizationId: otherOrgId })).rejects.toThrow();
  });

  it('sets a withdrawal date exactly when an application is withdrawn', async () => {
    await expect(application({ status: 'withdrawn' })).rejects.toThrow(
      /applications_withdrawn_chk/,
    );
    await expect(application({ matchScore: 140 })).rejects.toThrow(/applications_match_score_chk/);
  });

  it('allows one application per candidate and job, with append-only history', async () => {
    const app = await application();
    await expect(application()).rejects.toThrow();
    const event = await prisma.applicationEvent.create({
      data: { organizationId: orgId, applicationId: app.id, type: 'submitted' },
    });
    await expect(
      prisma.applicationEvent.update({ where: { id: event.id }, data: { type: 'edited' } }),
    ).rejects.toThrow(/append-only/);
    await expect(prisma.applicationEvent.delete({ where: { id: event.id } })).rejects.toThrow(
      /append-only/,
    );
    // Deleting the application removes its history through the cascade.
    await prisma.application.delete({ where: { id: app.id } });
    expect(await prisma.applicationEvent.count({ where: { applicationId: app.id } })).toBe(0);
  });
});
