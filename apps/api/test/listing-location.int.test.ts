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

// No other test file switches this sector: files run side by side, and sectors-all
// turns shops, restaurants, stays, offers and tours off when it finishes.
const SECTOR = 'services';

describe('a listing with its own map pin', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
    await h.prisma.sector.update({ where: { slug: SECTOR }, data: { isActive: true } });
  });
  afterAll(async () => {
    await h.prisma.sector.update({ where: { slug: SECTOR }, data: { isActive: false } });
    await h.close();
  });

  it('is found, mapped and named at its pin, and falls back to the branch when cleared', async () => {
    const anon = new Client(h.app);
    const owner = await signUpAndLogin(h, 'pin-owner');
    const org = await owner.client
      .post('/orgs', { name: `Pin Traders ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    await h.prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    // The head office is in Basantapur; the shop itself is in Balkot, about 6 km away.
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Head office',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    const pin = {
      lat: 27.6731,
      lng: 85.3661,
      source: 'map_pin',
      municipality: 'Suryabinayak',
      district: 'Bhaktapur',
      countryCode: 'NP',
    };
    const body = {
      sector: SECTOR,
      branchId: branch.body.data.id,
      title: `Balkot hardware ${randomUUID().slice(0, 6)}`,
      description: 'Tools, paint and plumbing supplies for homes around Balkot.',
      priceMin: 20,
      priceMax: 500,
      priceUnit: 'per item',
      location: pin,
    };
    const created = await owner.client
      .post(`/orgs/${orgId}/listings`, body)
      .then(expectStatus(201));
    const id = created.body.data.id as string;
    expect(created.body.data.spot).toMatchObject({
      municipality: 'Suryabinayak',
      source: 'map_pin',
    });
    await owner.client
      .post(`/orgs/${orgId}/listings/${id}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const page = await anon.get(`/listings/${id}`).then(expectStatus(200));
    expect(page.body.data.currency).toBe('NPR');
    expect(page.body.data.place.lat).toBeCloseTo(pin.lat, 4);
    expect(page.body.data.place.lng).toBeCloseTo(pin.lng, 4);

    const near = await anon
      .get(`/explore/${SECTOR}/listings?lat=${pin.lat}&lng=${pin.lng}&radiusKm=1`)
      .then(expectStatus(200));
    const hit = near.body.data.find((c: { id: string }) => c.id === id);
    expect(hit).toMatchObject({ area: 'Suryabinayak, Bhaktapur' });
    expect(hit.distanceKm).toBeLessThan(0.2);

    // Leaving the pin out keeps it; null goes back to the branch.
    const { location: _pin, ...withoutPin } = body;
    const kept = await owner.client
      .put(`/orgs/${orgId}/listings/${id}`, withoutPin)
      .then(expectStatus(200));
    expect(kept.body.data.spot).not.toBeNull();
    const cleared = await owner.client
      .put(`/orgs/${orgId}/listings/${id}`, { ...withoutPin, location: null })
      .then(expectStatus(200));
    expect(cleared.body.data.spot).toBeNull();
    const after = await anon.get(`/listings/${id}`).then(expectStatus(200));
    expect(after.body.data.place.lat).toBeCloseTo(PLACES.basantapur.lat, 4);
    const far = await anon
      .get(`/explore/${SECTOR}/listings?lat=${pin.lat}&lng=${pin.lng}&radiusKm=1`)
      .then(expectStatus(200));
    expect(far.body.data.some((c: { id: string }) => c.id === id)).toBe(false);
  });
});
