import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { Test, type TestingModule } from '@nestjs/testing';
import { JOB_IMPORT_KEYS, JOB_IMPORT_ORG_SLUG } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ConfigModule } from '../src/config/config.module';
import { loadLocalEnvFile } from '../src/config/env';
import { JOB_IMPORT_FETCH, JobImporter } from '../src/job-import/job-importer';
import { WORKER_PRISMA, workerPrismaProvider } from '../src/notifications/database.provider';

const HOUR = 3_600_000;

describe('importing jobs from a partner feed', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaClient;
  let importer: JobImporter;
  let feed: object[] = [];
  let status = 200;
  const feedId = randomUUID();
  const source = `feed:${feedId}`;
  const start = Date.now();

  const entry = (id: string, extra: object = {}) => ({
    id,
    title: `Cook ${id}`,
    company: 'Himal Kitchen',
    url: `https://partner.example/jobs/${id}`,
    city: 'Thamel, Kathmandu',
    description: '<p>Cook good food.</p>',
    ...extra,
  });
  const configure = (extra: object = {}) => {
    const value = {
      enabled: true,
      himalayas: { enabled: false },
      feeds: [
        {
          id: feedId,
          name: 'Partner Jobs',
          url: 'https://partner.example/feed.json',
          enabled: true,
          permission: true,
        },
      ],
      ...extra,
    };
    return prisma.systemSetting.upsert({
      where: { key: JOB_IMPORT_KEYS.CONFIG },
      create: { key: JOB_IMPORT_KEYS.CONFIG, value },
      update: { value },
    });
  };
  const stored = (externalId: string) =>
    prisma.importedJob.findUniqueOrThrow({
      where: { source_externalId: { source, externalId } },
      include: { listing: { include: { job: true, branch: { include: { location: true } } } } },
    });
  const clearSettings = () =>
    prisma.systemSetting.deleteMany({ where: { key: { in: Object.values(JOB_IMPORT_KEYS) } } });

  beforeAll(async () => {
    loadLocalEnvFile();
    moduleRef = await Test.createTestingModule({
      imports: [ConfigModule],
      providers: [
        workerPrismaProvider,
        {
          provide: JOB_IMPORT_FETCH,
          useValue: () => Promise.resolve(new Response(JSON.stringify(feed), { status })),
        },
        JobImporter,
      ],
    }).compile();
    prisma = moduleRef.get(WORKER_PRISMA);
    importer = moduleRef.get(JobImporter);
    await clearSettings();
    const admin = await prisma.user.create({
      data: { email: `import-${randomUUID()}@example.com`, fullName: 'Asha Admin' },
    });
    await prisma.organization.upsert({
      where: { slug: JOB_IMPORT_ORG_SLUG },
      create: {
        slug: JOB_IMPORT_ORG_SLUG,
        name: 'Jobs from other sites',
        createdById: admin.id,
      },
      update: {},
    });
  });

  afterAll(async () => {
    await prisma.listing.deleteMany({ where: { imported: { source } } });
    await clearSettings();
    await prisma.$disconnect();
    await moduleRef.close();
  });

  it('does nothing while switched off', async () => {
    expect(await importer.runIfDue()).toBeNull();
  });

  it('adds jobs in known places and skips the rest', async () => {
    await configure();
    feed = [
      entry('a'),
      entry('b', { city: 'Remote' }),
      entry('c', { city: 'Atlantis' }),
      entry('d', { deadline: '2020-01-01' }),
      entry('e', { city: 'Bhairahawa' }),
    ];
    const run = await importer.runIfDue(new Date(start));
    expect(run!.results).toMatchObject([{ ok: true, found: 5, added: 3, skipped: 2 }]);
    expect(run!.results[0]!.message).toMatch(/1 job names a place/);

    const a = await stored('a');
    expect(a.companyName).toBe('Himal Kitchen');
    expect(a.listing).toMatchObject({ status: 'published', description: 'Cook good food.' });
    expect(a.listing.branch!.location).toMatchObject({
      municipality: 'Thamel',
      district: 'Kathmandu',
      countryCode: 'NP',
    });
    expect(a.listing.expiresAt!.getTime()).toBe(start + 72 * HOUR);
    expect((await stored('b')).listing).toMatchObject({
      branchId: null,
      job: { workMode: 'remote' },
    });
    expect((await stored('e')).listing.branch!.location.district).toBe('Rupandehi');
    // Not due again until the interval passes.
    expect(await importer.runIfDue(new Date(start + HOUR))).toBeNull();
  });

  it('refreshes, closes jobs the source dropped, and leaves moderated ones alone', async () => {
    const b = await stored('b');
    await prisma.listing.update({ where: { id: b.listingId }, data: { status: 'removed' } });
    feed = [entry('a', { title: 'Head cook' }), entry('b')];
    const run = await importer.runIfDue(new Date(start + 24 * HOUR));
    expect(run!.results).toMatchObject([{ added: 0, refreshed: 1, closed: 1, skipped: 1 }]);
    const a = await stored('a');
    expect(a.listing.title).toBe('Head cook');
    expect(a.listing.expiresAt!.getTime()).toBe(start + 96 * HOUR);
    expect((await stored('b')).listing.status).toBe('removed');
    expect((await stored('e')).listing.status).toBe('closed');
  });

  it('keeps jobs when the site is down, and says so', async () => {
    status = 503;
    const run = await importer.runIfDue(new Date(start + 48 * HOUR));
    expect(run!.results).toMatchObject([{ ok: false, message: expect.stringContaining('503') }]);
    expect((await stored('a')).listing.status).toBe('published');
  });

  it('stops at the stop time', async () => {
    await configure({ endsAt: new Date(start + 50 * HOUR).toISOString() });
    expect(await importer.runIfDue(new Date(start + 100 * HOUR))).toBeNull();
  });
});
