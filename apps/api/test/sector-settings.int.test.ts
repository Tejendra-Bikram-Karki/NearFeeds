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
} from './support/harness';

describe('sector settings: custom sectors, fields and categories', () => {
  let h: Harness;
  const slug = `car-rentals-${randomUUID().slice(0, 6)}`;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.prisma.businessListing.deleteMany({ where: { listing: { sector: { slug } } } });
    await h.prisma.listing.deleteMany({ where: { sector: { slug } } });
    await h.prisma.sector.deleteMany({ where: { slug } });
    await h.close();
  });

  it('lets a platform admin build a sector, and businesses fill in its fields', async () => {
    const anon = new Client(h.app);
    const admin = await platformAdmin(h, 'super_admin');
    const member = await signUpAndLogin(h, 'sector-settings-member');

    const draft = { slug, name: 'Car rentals', icon: 'map', kind: 'place' };
    expect((await member.client.post('/admin/sectors', draft)).status).toBe(403);
    expect(
      (await admin.client.post('/admin/sectors', { ...draft, slug: 'Bad Slug!' })).status,
    ).toBe(422);
    expect((await admin.client.post('/admin/sectors', { ...draft, kind: 'people' })).status).toBe(
      422,
    );
    const created = await admin.client.post('/admin/sectors', draft).then(expectStatus(201));
    expect(created.body.data).toMatchObject({
      slug,
      kind: 'place',
      isActive: false,
      isBuiltIn: false,
      fields: [],
      categories: [],
    });
    expect((await admin.client.post('/admin/sectors', draft)).status).toBe(409);

    // Fields: unique keys, choices need options.
    const fields = [
      { key: 'seats', label: 'Seats', type: 'number', required: true, showOnCard: true },
      {
        key: 'fuel',
        label: 'Fuel',
        type: 'choice',
        options: ['Petrol', 'Diesel', 'Electric'],
        showOnCard: true,
      },
      { key: 'driver', label: 'Comes with a driver', type: 'yes_no' },
      { key: 'notes', label: 'Pick-up notes', type: 'long_text', help: 'Where to meet' },
    ];
    expect(
      (
        await admin.client.patch(`/admin/sectors/${slug}`, {
          fields: [fields[0], { ...fields[0], label: 'Again' }],
        })
      ).status,
    ).toBe(422);
    expect(
      (
        await admin.client.patch(`/admin/sectors/${slug}`, {
          fields: [{ key: 'fuel', label: 'Fuel', type: 'choice', options: ['Petrol'] }],
        })
      ).status,
    ).toBe(422);
    await admin.client
      .patch(`/admin/sectors/${slug}`, { fields, isActive: true, icon: 'store' })
      .then(expectStatus(200));
    expect((await admin.client.patch('/admin/sectors/walk', { fields: [fields[0]] })).status).toBe(
      400,
    );

    // Categories: add, rename, hide, delete.
    const withCats = await admin.client
      .post(`/admin/sectors/${slug}/categories`, { name: 'SUVs & jeeps' })
      .then(expectStatus(201));
    const suv = withCats.body.data.categories[0];
    expect(suv).toMatchObject({ slug: 'suvs-jeeps', name: 'SUVs & jeeps', isActive: true });
    expect(
      (await admin.client.post(`/admin/sectors/${slug}/categories`, { name: 'suvs & JEEPS' }))
        .status,
    ).toBe(409);
    const small = await admin.client
      .post(`/admin/sectors/${slug}/categories`, { name: 'Small cars' })
      .then(expectStatus(201));
    const smallId = small.body.data.categories.find(
      (c: { name: string }) => c.name === 'Small cars',
    ).id;
    await admin.client
      .patch(`/admin/sectors/${slug}/categories/${suv.id}`, { name: 'SUVs and jeeps' })
      .then(expectStatus(200));
    const removed = await admin.client
      .delete(`/admin/sectors/${slug}/categories/${smallId}`)
      .then(expectStatus(200));
    expect(removed.body.data.categories).toHaveLength(1);

    const open = await anon.get(`/sectors/${slug}`).then(expectStatus(200));
    expect(open.body.data.fields.map((f: { key: string }) => f.key)).toEqual([
      'seats',
      'fuel',
      'driver',
      'notes',
    ]);
    expect(open.body.data.categories).toEqual([
      expect.objectContaining({ name: 'SUVs and jeeps' }),
    ]);

    // A verified business lists a car with the sector's fields.
    const owner = await signUpAndLogin(h, 'car-owner');
    const org = await owner.client
      .post('/orgs', { name: `Valley Cars ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    await h.prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Garage',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    const base = {
      sector: slug,
      branchId: branch.body.data.id,
      categoryId: suv.id,
      title: 'Toyota Land Cruiser with driver',
      description: 'A seven-seat four by four for mountain roads, with an experienced driver.',
      lifetimeDays: 90,
    };
    const missing = await owner.client.post(`/orgs/${orgId}/listings`, base);
    expect(missing.status).toBe(422);
    expect(missing.body.errors).toEqual([
      expect.objectContaining({ path: 'fields.seats', message: 'Seats is required.' }),
    ]);
    const badChoice = await owner.client.post(`/orgs/${orgId}/listings`, {
      ...base,
      fields: { seats: 7, fuel: 'Coal' },
    });
    expect(badChoice.status).toBe(422);
    const listing = await owner.client
      .post(`/orgs/${orgId}/listings`, {
        ...base,
        fields: { seats: '7', fuel: 'Diesel', driver: true, notes: '  ', unknown: 'x' },
      })
      .then(expectStatus(201));
    const id = listing.body.data.id as string;
    expect(listing.body.data.customFields).toEqual({ seats: 7, fuel: 'Diesel', driver: true });
    await owner.client
      .post(`/orgs/${orgId}/listings/${id}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const page = await anon.get(`/listings/${id}`).then(expectStatus(200));
    expect(page.body.data.details).toEqual([
      { key: 'seats', label: 'Seats', type: 'number', value: 7 },
      { key: 'fuel', label: 'Fuel', type: 'choice', value: 'Diesel' },
      { key: 'driver', label: 'Comes with a driver', type: 'yes_no', value: true },
    ]);
    expect(page.body.data.sector).not.toHaveProperty('config');
    const list = await anon.get(`/explore/${slug}/listings`).then(expectStatus(200));
    expect(list.body.data[0].highlights.map((d: { label: string }) => d.label)).toEqual([
      'Seats',
      'Fuel',
    ]);

    // Kind is fixed once listings exist; sectors with listings or built in cannot be deleted.
    expect((await admin.client.patch(`/admin/sectors/${slug}`, { kind: 'tour' })).status).toBe(409);
    expect((await admin.client.delete(`/admin/sectors/${slug}`)).status).toBe(409);
    expect((await admin.client.delete('/admin/sectors/shops')).status).toBe(400);
    expect((await member.client.delete(`/admin/sectors/${slug}`)).status).toBe(403);

    const detail = await admin.client.get(`/admin/sectors/${slug}`).then(expectStatus(200));
    expect(detail.body.data).toMatchObject({ liveListings: 1, totalListings: 1 });

    // An empty custom sector can be deleted.
    const spare = `spare-${randomUUID().slice(0, 6)}`;
    await admin.client
      .post('/admin/sectors', { slug: spare, name: 'Spare', kind: 'offer' })
      .then(expectStatus(201));
    await admin.client.delete(`/admin/sectors/${spare}`).then(expectStatus(204));
    expect((await admin.client.get(`/admin/sectors/${spare}`)).status).toBe(404);
  });
});
