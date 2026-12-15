import { randomUUID } from 'node:crypto';
import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';

config({ path: ['../.env', '.env'], quiet: true });

/** Job listing rules enforced by the database itself. */
describe('job listing constraints', () => {
  let prisma: PrismaClient;
  const tag = randomUUID().slice(0, 8);
  let userId: string;
  let sectorId: string;
  let orgId: string;
  let otherBranchId: string;

  async function location(): Promise<string> {
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      INSERT INTO geo.locations (point, source)
      VALUES (ST_SetSRID(ST_MakePoint(85.3067, 27.7042), 4326)::geography, 'manual')
      RETURNING id`;
    return rows[0]!.id;
  }

  const listing = (extra: object = {}) =>
    prisma.listing.create({
      data: {
        sectorId,
        organizationId: orgId,
        createdById: userId,
        title: `test-${tag} job`,
        description: 'Keep the books and file VAT returns every month.',
        ...extra,
      },
    });

  beforeAll(async () => {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required for integration tests');
    prisma = createPrismaClient({ connectionString: url });
    sectorId = (await prisma.sector.findUniqueOrThrow({ where: { slug: 'jobs' } })).id;
    userId = (
      await prisma.user.create({
        data: { fullName: `test-${tag}-owner`, email: `jobs-${tag}@example.com` },
      })
    ).id;
    orgId = (
      await prisma.organization.create({
        data: { slug: `test-${tag}`, name: 'Test org', createdById: userId },
      })
    ).id;
    const other = await prisma.organization.create({
      data: { slug: `test-${tag}-other`, name: 'Other org', createdById: userId },
    });
    otherBranchId = (
      await prisma.branch.create({
        data: { organizationId: other.id, name: 'Theirs', locationId: await location() },
      })
    ).id;
  });

  afterAll(async () => {
    await prisma.organization.deleteMany({ where: { slug: { startsWith: `test-${tag}` } } });
    await prisma.user.deleteMany({ where: { fullName: { startsWith: `test-${tag}` } } });
    await prisma.$disconnect();
  });

  // Jobs are capped at 90 days by validation; places and tours may stay up a year.
  it('keeps listing lifetimes between 7 and 365 days', async () => {
    await expect(listing({ lifetimeDays: 3 })).rejects.toThrow(/listings_lifetime_chk/);
    await expect(listing({ lifetimeDays: 400 })).rejects.toThrow(/listings_lifetime_chk/);
    await listing({ lifetimeDays: 365 });
  });

  it('requires publication dates on live and paused jobs', async () => {
    await expect(listing({ status: 'published' })).rejects.toThrow(/listings_published_chk/);
    const now = new Date();
    await listing({
      status: 'published',
      publishedAt: now,
      expiresAt: new Date(now.getTime() + 30 * 86_400_000),
    });
  });

  it('sets a closing date exactly when a job is closed', async () => {
    await expect(listing({ status: 'closed' })).rejects.toThrow(/listings_closed_chk/);
    await expect(listing({ closedAt: new Date() })).rejects.toThrow(/listings_closed_chk/);
    await listing({ status: 'closed', closedAt: new Date() });
  });

  it("only places a job at one of its own organization's branches", async () => {
    await expect(listing({ branchId: otherBranchId })).rejects.toThrow();
  });

  it('checks openings, salary range and experience', async () => {
    const { id } = await listing();
    const job = (extra: object) =>
      prisma.jobPosting.create({
        data: { listingId: id, employmentType: 'full_time', workMode: 'on_site', ...extra },
      });
    await expect(job({ openings: 0 })).rejects.toThrow(/job_postings_openings_chk/);
    await expect(job({ salaryMin: 50000, salaryMax: 30000 })).rejects.toThrow(
      /job_postings_salary_chk/,
    );
    await expect(job({ minExperienceYears: -1 })).rejects.toThrow(/job_postings_experience_chk/);
    await job({ salaryMin: 30000, salaryMax: 50000, minExperienceYears: 2 });
  });

  it('indexes title and description for full-text search', async () => {
    const { id } = await listing({ title: `test-${tag} Bookkeeper` });
    const rows = await prisma.$queryRaw<{ id: string }[]>`
      SELECT id FROM market.listings
      WHERE id = ${id}::uuid AND search @@ plainto_tsquery('simple', 'vat bookkeeper')`;
    expect(rows).toHaveLength(1);
  });
});
