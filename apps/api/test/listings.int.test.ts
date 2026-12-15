import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  platformAdmin,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);
const OPENED = ['restaurants', 'offers'];

describe('business listings (places, offers, tours)', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
    await h.prisma.sector.updateMany({ where: { slug: { in: OPENED } }, data: { isActive: true } });
  });
  afterAll(async () => {
    // Leave the shared database as seeded.
    await h.prisma.sector.updateMany({
      where: { slug: { in: OPENED } },
      data: { isActive: false },
    });
    await h.close();
  });

  async function business(label: string, verified: boolean) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `${label} ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Main shop',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    if (verified) {
      await h.prisma.organization.update({
        where: { id: orgId },
        data: { verification: 'verified', verifiedAt: new Date() },
      });
    }
    return { ...owner, orgId, branchId: branch.body.data.id as string };
  }

  it('takes a restaurant listing through review to public nearby search', async () => {
    const anon = new Client(h.app);
    const cafe = await business('cafe-owner', false);
    const photo = await uploadDocument(
      cafe.client,
      { kind: 'listing_image', fileName: 'momo.png', contentType: 'image/png' },
      PNG,
    );
    const title = `Himalayan Momo House ${randomUUID().slice(0, 6)}`;
    const base = {
      sector: 'restaurants',
      branchId: cafe.branchId,
      title,
      description: 'Steamed and fried momos, thukpa and sel roti, made fresh every morning.',
      priceMin: 150,
      priceMax: 450,
      priceUnit: 'per plate',
      openingHours: 'Every day 8am to 9pm',
      features: ['Family seating', 'Takeaway'],
      imageIds: [photo.id],
      lifetimeDays: 365,
    };

    // Closed and job sectors take no business listings.
    expect(
      (await cafe.client.post(`/orgs/${cafe.orgId}/listings`, { ...base, sector: 'stays' })).status,
    ).toBe(400);
    expect(
      (await cafe.client.post(`/orgs/${cafe.orgId}/listings`, { ...base, sector: 'jobs' })).status,
    ).toBe(400);
    // Someone else's photo is refused.
    const stranger = await signUpAndLogin(h, 'listing-stranger');
    const theirs = await uploadDocument(
      stranger.client,
      { kind: 'listing_image', fileName: 'x.png', contentType: 'image/png' },
      PNG,
    );
    expect(
      (await cafe.client.post(`/orgs/${cafe.orgId}/listings`, { ...base, imageIds: [theirs.id] }))
        .status,
    ).toBe(400);
    expect((await stranger.client.get(`/orgs/${cafe.orgId}/listings`)).status).toBe(404);

    const created = await cafe.client
      .post(`/orgs/${cafe.orgId}/listings`, base)
      .then(expectStatus(201));
    const listing = created.body.data;
    expect(listing).toMatchObject({
      kind: 'place',
      status: 'draft',
      lifetimeDays: 365,
      sector: { slug: 'restaurants' },
      priceMin: 150,
      discountPercent: null,
      imageIds: [photo.id],
    });
    expect((await anon.get(`/listings/${listing.id}`)).status).toBe(404);
    // Drafts' photos: the uploader yes, the public no.
    expect((await cafe.client.get(`/listings/media/${photo.id}`)).status).toBe(302);
    expect((await anon.get(`/listings/media/${photo.id}`)).status).toBe(404);

    const sent = await cafe.client
      .post(`/orgs/${cafe.orgId}/listings/${listing.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(sent.body.data.status).toBe('pending_approval');

    const member = await signUpAndLogin(h, 'listing-member');
    expect((await member.client.get('/admin/listings')).status).toBe(403);
    const admin = await platformAdmin(h, 'super_admin');
    const queue = await admin.client.get('/admin/listings').then(expectStatus(200));
    expect(queue.body.data.map((l: { id: string }) => l.id)).toContain(listing.id);
    // Moderators see the photos of what they review; other members do not.
    expect((await admin.client.get(`/listings/media/${photo.id}`)).status).toBe(302);
    expect((await member.client.get(`/listings/media/${photo.id}`)).status).toBe(404);
    const overview = await admin.client.get('/admin/overview').then(expectStatus(200));
    expect(overview.body.data.listings.pending).toBeGreaterThan(0);
    // Business listings stay out of the jobs queue.
    const jobsQueue = await admin.client.get('/admin/jobs').then(expectStatus(200));
    expect(jobsQueue.body.data.map((j: { id: string }) => j.id)).not.toContain(listing.id);

    expect(
      (
        await admin.client.post(`/admin/listings/${listing.id}/decision`, {
          decision: 'rejected',
        })
      ).status,
    ).toBe(400);
    await admin.client
      .post(`/admin/listings/${listing.id}/decision`, { decision: 'approved' })
      .then(expectStatus(204));

    const page = await anon.get(`/listings/${listing.id}`).then(expectStatus(200));
    expect(page.body.data).toMatchObject({
      title,
      kind: 'place',
      organization: { id: cafe.orgId },
      place: { lat: expect.closeTo(PLACES.basantapur.lat, 3) },
    });
    expect(page.body.data.moderationReason).toBeUndefined();
    expect((await anon.get(`/listings/media/${photo.id}`)).status).toBe(302);

    const near = await anon
      .get(
        `/explore/restaurants/listings?lat=${PLACES.basantapur.lat}&lng=${PLACES.basantapur.lng}&radiusKm=5&q=momo`,
      )
      .then(expectStatus(200));
    const hit = near.body.data.find((l: { id: string }) => l.id === listing.id);
    expect(hit).toMatchObject({ kind: 'place', imageId: photo.id, distanceKm: 0, priceMin: 150 });
    const far = await anon
      .get(`/explore/restaurants/listings?lat=28.2096&lng=83.9856&radiusKm=5`)
      .then(expectStatus(200));
    expect(far.body.data.map((l: { id: string }) => l.id)).not.toContain(listing.id);
    const newest = await anon.get('/explore/restaurants/listings').then(expectStatus(200));
    expect(newest.body.data.map((l: { id: string }) => l.id)).toContain(listing.id);
    expect((await anon.get('/explore/stays/listings')).status).toBe(404);

    const sitemap = await anon.get('/listings/sitemap').then(expectStatus(200));
    expect(sitemap.body.data.map((l: { id: string }) => l.id)).toContain(listing.id);

    // An unverified business's new text goes back to review.
    const edited = await cafe.client
      .put(`/orgs/${cafe.orgId}/listings/${listing.id}`, { ...base, title: `${title} and Cafe` })
      .then(expectStatus(200));
    expect(edited.body.data.status).toBe('pending_approval');
    expect((await anon.get(`/listings/${listing.id}`)).status).toBe(404);
  });

  it('publishes a verified offer at once and takes it down at its end date', async () => {
    const anon = new Client(h.app);
    const shop = await business('offer-owner', true);
    const base = {
      sector: 'offers',
      branchId: shop.branchId,
      title: `Dashain sale ${randomUUID().slice(0, 6)}`,
      description: 'Twenty percent off every jacket and sweater for the festival season.',
      discountPercent: 20,
      offerCode: 'DASHAIN20',
    };
    expect((await shop.client.post(`/orgs/${shop.orgId}/listings`, base)).status).toBe(400);
    expect(
      (
        await shop.client.post(`/orgs/${shop.orgId}/listings`, {
          ...base,
          discountPercent: 99,
          endsAt: new Date(Date.now() + 86_400_000).toISOString(),
        })
      ).status,
    ).toBe(422);

    const endsAt = new Date(Date.now() + 5 * 86_400_000);
    const offer = await shop.client
      .post(`/orgs/${shop.orgId}/listings`, { ...base, endsAt: endsAt.toISOString() })
      .then(expectStatus(201));
    expect(offer.body.data).toMatchObject({ kind: 'offer', discountPercent: 20 });
    const live = await shop.client
      .post(`/orgs/${shop.orgId}/listings/${offer.body.data.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(live.body.data.status).toBe('published');
    expect(new Date(live.body.data.expiresAt).getTime()).toBe(endsAt.getTime());
    const shown = await anon.get(`/listings/${offer.body.data.id}`).then(expectStatus(200));
    expect(shown.body.data).toMatchObject({ offerCode: 'DASHAIN20', discountPercent: 20 });

    // Once the sector closes, its listings leave public view.
    await h.prisma.sector.update({ where: { slug: 'offers' }, data: { isActive: false } });
    expect((await anon.get(`/listings/${offer.body.data.id}`)).status).toBe(404);
    await h.prisma.sector.update({ where: { slug: 'offers' }, data: { isActive: true } });

    await shop.client
      .post(`/orgs/${shop.orgId}/listings/${offer.body.data.id}/actions`, { action: 'close' })
      .then(expectStatus(200));
    expect((await anon.get(`/listings/${offer.body.data.id}`)).status).toBe(404);
    const mine = await shop.client.get(`/orgs/${shop.orgId}/listings`).then(expectStatus(200));
    expect(mine.body.data[0]).toMatchObject({ status: 'closed' });
    // Business listings never show up as jobs.
    const jobs = await shop.client.get(`/orgs/${shop.orgId}/jobs`).then(expectStatus(200));
    expect(jobs.body.data).toEqual([]);
  });
});
