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

const BUSINESS_SECTORS = [
  { slug: 'shops', kind: 'place', extra: { openingHours: 'Sun-Fri 9am-8pm' } },
  { slug: 'restaurants', kind: 'place', extra: { priceMin: 200, priceUnit: 'per plate' } },
  { slug: 'stays', kind: 'place', extra: { priceMin: 2500, priceUnit: 'per night' } },
  {
    slug: 'offers',
    kind: 'offer',
    extra: { discountPercent: 15, endsAt: new Date(Date.now() + 7 * 86_400_000).toISOString() },
  },
  {
    slug: 'tours',
    kind: 'tour',
    extra: {
      durationDays: 3,
      priceMin: 15000,
      priceUnit: 'per person',
      startsAt: new Date(Date.now() + 14 * 86_400_000).toISOString(),
    },
  },
] as const;

describe('every business sector, switched on, works end to end', () => {
  let h: Harness;
  let org: { orgId: string; branchId: string; client: Client };

  beforeAll(async () => {
    h = await createHarness();
    await h.prisma.sector.updateMany({
      where: { slug: { in: BUSINESS_SECTORS.map((s) => s.slug) } },
      data: { isActive: true },
    });
    const owner = await signUpAndLogin(h, 'all-sectors');
    const created = await owner.client
      .post('/orgs', { name: `All Sectors ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = created.body.data.id as string;
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Front desk',
        isHeadquarters: true,
        location: PLACES.balkot,
      })
      .then(expectStatus(201));
    await h.prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    org = { orgId, branchId: branch.body.data.id, client: owner.client };
  });
  afterAll(async () => {
    await h.prisma.sector.updateMany({
      where: { slug: { in: BUSINESS_SECTORS.map((s) => s.slug) } },
      data: { isActive: false },
    });
    await h.close();
  });

  for (const sector of BUSINESS_SECTORS) {
    it(`${sector.slug}: list, publish, find nearby, open, close`, async () => {
      const anon = new Client(h.app);
      const info = await anon.get(`/sectors/${sector.slug}`).then(expectStatus(200));
      expect(info.body.data.kind).toBe(sector.kind);
      const category = info.body.data.categories[0];
      const title = `${sector.slug} listing ${randomUUID().slice(0, 6)}`;
      const created = await org.client
        .post(`/orgs/${org.orgId}/listings`, {
          sector: sector.slug,
          branchId: org.branchId,
          categoryId: category.id,
          title,
          description: `A test ${sector.slug} listing with enough words to describe it properly.`,
          ...sector.extra,
        })
        .then(expectStatus(201));
      const id = created.body.data.id as string;
      expect(created.body.data.kind).toBe(sector.kind);
      await org.client
        .post(`/orgs/${org.orgId}/listings/${id}/actions`, { action: 'publish' })
        .then(expectStatus(200));

      const near = await anon
        .get(
          `/explore/${sector.slug}/listings?lat=${PLACES.balkot.lat}&lng=${PLACES.balkot.lng}&radiusKm=2&category=${category.slug}`,
        )
        .then(expectStatus(200));
      expect(near.body.data.map((l: { id: string }) => l.id)).toContain(id);
      const page = await anon.get(`/listings/${id}`).then(expectStatus(200));
      expect(page.body.data).toMatchObject({
        title,
        kind: sector.kind,
        sector: { slug: sector.slug },
      });

      // Another sector's search never shows it.
      const other = sector.slug === 'shops' ? 'restaurants' : 'shops';
      const elsewhere = await anon
        .get(
          `/explore/${other}/listings?lat=${PLACES.balkot.lat}&lng=${PLACES.balkot.lng}&radiusKm=2`,
        )
        .then(expectStatus(200));
      expect(elsewhere.body.data.map((l: { id: string }) => l.id)).not.toContain(id);

      await org.client
        .post(`/orgs/${org.orgId}/listings/${id}/actions`, { action: 'close' })
        .then(expectStatus(200));
      expect((await anon.get(`/listings/${id}`)).status).toBe(404);
    });
  }

  it('keeps business listings out of every jobs surface', async () => {
    const anon = new Client(h.app);
    const jobs = await anon
      .post('/discovery/jobs', {
        origin: { lat: PLACES.balkot.lat, lng: PLACES.balkot.lng },
        radiusKm: 2,
      })
      .then(expectStatus(200));
    for (const j of jobs.body.data as { title: string }[]) {
      expect(j.title).not.toMatch(/listing [0-9a-f]{6}$/);
    }
    const mine = await org.client.get(`/orgs/${org.orgId}/jobs`).then(expectStatus(200));
    expect(mine.body.data).toEqual([]);
  });
});
