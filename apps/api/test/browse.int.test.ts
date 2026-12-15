import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
} from './support/harness';

describe('browse pages (SEO landing lists)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.close();
  });

  it('lists live jobs by district and category, and 404s unknown slugs', async () => {
    const anon = new Client(h.app);
    const categories = await anon.get('/taxonomy/job-categories').then(expectStatus(200));
    const category = categories.body.data.find((c: { slug: string }) => c.slug === 'it-software');
    const owner = await signUpAndLogin(h, 'browse-owner');
    const org = await owner.client
      .post('/orgs', { name: `Browse ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Office',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    await h.prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    const title = `Developer ${randomUUID().slice(0, 6)}`;
    const job = await owner.client
      .post(`/orgs/${orgId}/jobs`, {
        title,
        description: 'Build and maintain our web applications with a small friendly team.',
        categoryId: category.id,
        branchId: branch.body.data.id,
        employmentType: 'full_time',
        workMode: 'on_site',
      })
      .then(expectStatus(201));
    await owner.client
      .post(`/orgs/${orgId}/jobs/${job.body.data.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const index = await anon.get('/browse').then(expectStatus(200));
    const place = index.body.data.places.find((p: { jobs: number }) => p.jobs > 0);
    expect(place).toEqual({
      name: expect.any(String),
      slug: expect.any(String),
      jobs: expect.any(Number),
    });
    expect(place.slug).toMatch(/^[a-z0-9-]+$/);
    expect(
      index.body.data.categories.find((c: { slug: string }) => c.slug === 'it-software').jobs,
    ).toBeGreaterThan(0);

    const byPlace = await anon.get(`/browse/places/${place.slug}`).then(expectStatus(200));
    expect(byPlace.body.data).toMatchObject({ place: { slug: place.slug }, page: 1 });
    expect(byPlace.body.data.total).toBeGreaterThan(0);

    const byCat = await anon.get('/browse/categories/it-software').then(expectStatus(200));
    expect(byCat.body.data.category).toMatchObject({ slug: 'it-software' });
    expect(byCat.body.data.jobs.map((j: { title: string }) => j.title)).toContain(title);

    expect((await anon.get('/browse/places/atlantis')).status).toBe(404);
    expect((await anon.get('/browse/categories/nope')).status).toBe(404);
    expect((await anon.get('/browse/categories/it-software?page=0')).status).toBe(422);
  });
});
