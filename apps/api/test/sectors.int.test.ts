import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

describe('sector registry', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    // Leave the shared database as seeded.
    await h.prisma.sector.update({ where: { slug: 'community' }, data: { isActive: false } });
    await h.close();
  });

  it('lists open sectors publicly and lets a platform admin switch one on', async () => {
    const anon = new Client(h.app);
    const open = await anon.get('/sectors').then(expectStatus(200));
    expect(open.body.data.map((s: { slug: string }) => s.slug)).toContain('jobs');
    expect(open.body.data.find((s: { slug: string }) => s.slug === 'jobs')).toMatchObject({
      kind: 'job',
      isActive: true,
    });
    expect((await anon.get('/sectors/community')).status).toBe(404);

    const member = await signUpAndLogin(h, 'sector-member');
    expect((await member.client.get('/admin/sectors')).status).toBe(403);
    expect((await member.client.patch('/admin/sectors/community', { isActive: true })).status).toBe(
      403,
    );

    const admin = await platformAdmin(h, 'super_admin');
    const all = await admin.client.get('/admin/sectors').then(expectStatus(200));
    const restaurants = all.body.data.find((s: { slug: string }) => s.slug === 'restaurants');
    // Other test files switch business sectors on and off, so only its shape is checked here.
    expect(restaurants).toMatchObject({ kind: 'place', isActive: expect.any(Boolean) });
    expect(restaurants.categories).toBeGreaterThan(0);

    const on = await admin.client
      .patch('/admin/sectors/community', { isActive: true, description: 'Local notices' })
      .then(expectStatus(200));
    expect(on.body.data).toMatchObject({ slug: 'community', isActive: true });
    const sector = await anon.get('/sectors/community').then(expectStatus(200));
    expect(sector.body.data).toMatchObject({ description: 'Local notices' });

    const off = await admin.client.patch('/admin/sectors/jobs', { isActive: false });
    expect(off.status).toBe(400);
    expect((await admin.client.patch('/admin/sectors/nope', { isActive: true })).status).toBe(404);
    expect((await admin.client.patch('/admin/sectors/community', {})).status).toBe(422);

    const overview = await admin.client.get('/admin/overview').then(expectStatus(200));
    expect(overview.body.data.sectors.total).toBeGreaterThanOrEqual(13);
  });
});
