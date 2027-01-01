import { randomUUID } from 'node:crypto';
import { JOB_IMPORT_KEYS, JOB_IMPORT_ORG_SLUG } from '@nearfeeds/constants';
import type { Response } from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  type Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

const must = (res: Response, status: number) => expectStatus(status)(res);

describe('job import admin', () => {
  let h: Harness;
  let admin: Client;
  let seeker: Client;
  const tag = randomUUID().slice(0, 8);

  const clearSettings = () =>
    h.prisma.systemSetting.deleteMany({ where: { key: { in: Object.values(JOB_IMPORT_KEYS) } } });

  beforeAll(async () => {
    h = await createHarness();
    await clearSettings();
    admin = (await platformAdmin(h, 'super_admin')).client;
    seeker = (await signUpAndLogin(h, 'import-seeker')).client;
  });
  afterAll(async () => {
    await h.prisma.listing.deleteMany({ where: { imported: { source: `test-${tag}` } } });
    await clearSettings();
    await h.close();
  });

  /** A job as the worker stores it. */
  async function importedJob() {
    const org = await h.prisma.organization.findUniqueOrThrow({
      where: { slug: JOB_IMPORT_ORG_SLUG },
    });
    const sector = await h.prisma.sector.findUniqueOrThrow({ where: { slug: 'jobs' } });
    return h.prisma.listing.create({
      data: {
        sectorId: sector.id,
        organizationId: org.id,
        createdById: org.createdById,
        title: `Remote writer ${tag}`,
        description: 'Write useful things for people.',
        status: 'published',
        publishedAt: new Date(),
        expiresAt: new Date(Date.now() + 86_400_000),
        job: { create: { employmentType: 'full_time', workMode: 'remote' } },
        imported: {
          create: {
            source: `test-${tag}`,
            sourceName: 'Himalayas',
            externalId: tag,
            companyName: 'Words Ltd',
            applyUrl: 'https://himalayas.app/jobs/1',
            lastSeenAt: new Date(),
          },
        },
      },
    });
  }

  it('is for staff who manage settings only', async () => {
    must(await seeker.get('/admin/job-import'), 403);
    must(await seeker.put('/admin/job-import', { enabled: true }), 403);
  });

  it('is off until started, and checks what is saved', async () => {
    const first = must(await admin.get('/admin/job-import'), 200).body.data;
    expect(first).toMatchObject({ state: 'off', pending: false, config: { country: 'NP' } });
    must(await admin.post('/admin/job-import/run'), 409);

    const feed = { id: 'f1', name: 'Merojob', url: 'https://feeds.example.com/x', enabled: true };
    must(await admin.put('/admin/job-import', { feeds: [feed] }), 422);
    must(
      await admin.put('/admin/job-import', {
        feeds: [{ ...feed, url: 'https://169.254.169.254/x', permission: true }],
      }),
      400,
    );
    must(
      await admin.put('/admin/job-import', {
        startsAt: '2027-02-02T00:00:00Z',
        endsAt: '2027-02-01T00:00:00Z',
      }),
      422,
    );
    // The general settings page cannot bypass those checks.
    must(await admin.patch(`/admin/settings/${JOB_IMPORT_KEYS.CONFIG}`, { value: 'x' }), 400);
  });

  it('starts, asks the worker for a first run, and can be scheduled', async () => {
    const on = must(await admin.put('/admin/job-import', { enabled: true }), 200).body.data;
    expect(on).toMatchObject({ state: 'on', pending: true });
    const later = new Date(Date.now() + 86_400_000).toISOString();
    const waiting = await admin.put('/admin/job-import', { enabled: true, startsAt: later });
    expect(must(waiting, 200).body.data).toMatchObject({
      state: 'scheduled',
      pending: false,
    });
  });

  it('shows an imported job under its real employer and sends applicants to the source', async () => {
    const job = await importedJob();
    const page = must(await seeker.get(`/jobs/${job.id}`), 200).body.data;
    expect(page.organization.name).toBe('Words Ltd');
    expect(page.external).toEqual({
      sourceName: 'Himalayas',
      applyUrl: 'https://himalayas.app/jobs/1',
    });
    const found = await seeker.post('/discovery/jobs', {
      origin: { lat: 27.7172, lng: 85.324 },
      q: tag,
    });
    expect(must(found, 200).body.meta.remote).toMatchObject([
      { id: job.id, sourceName: 'Himalayas', organization: { name: 'Words Ltd' } },
    ]);
    const applied = must(await seeker.post(`/jobs/${job.id}/applications`, {}), 400);
    expect(applied.body.detail).toContain('Himalayas');
    const sitemap = must(await seeker.get('/sitemap'), 200).body.data;
    expect(sitemap.jobs.map((j: { id: string }) => j.id)).not.toContain(job.id);
    expect(sitemap.organizations.map((o: { slug: string }) => o.slug)).not.toContain(
      JOB_IMPORT_ORG_SLUG,
    );

    const cleared = must(await admin.post('/admin/job-import/clear'), 200).body.data;
    expect(cleared).toMatchObject({ state: 'off', live: 0 });
    must(await seeker.get(`/jobs/${job.id}`), 404);
  });
});
