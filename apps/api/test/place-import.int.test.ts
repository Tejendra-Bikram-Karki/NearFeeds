import { randomInt } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

/** A stand-in for the Overpass API that answers with fixed places. */
function fakeOverpass(elements: unknown[]) {
  const queries: string[] = [];
  let status = 200;
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      queries.push(new URLSearchParams(body).get('data') ?? '');
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(status === 200 ? { elements } : { error: 'busy' }));
    });
  });
  return {
    queries,
    setStatus: (s: number) => (status = s),
    start: () =>
      new Promise<string>((resolve) =>
        server.listen(0, '127.0.0.1', () =>
          resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/interpreter`),
        ),
      ),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

// Unique OSM ids per run, so reruns against the shared database start fresh.
const base = randomInt(1_000_000_000, 2_000_000_000);
const ELEMENTS = [
  {
    type: 'node',
    id: base,
    lat: 27.7155,
    lon: 85.3123,
    tags: {
      amenity: 'restaurant',
      name: `OSM Momo Corner ${base}`,
      cuisine: 'nepalese;tibetan',
      'addr:city': 'Kathmandu',
      'addr:street': 'Thamel Marg',
      phone: '+977 1-4412345',
      website: 'momocorner.example.com',
      opening_hours: 'Mo-Su 09:00-21:00',
      outdoor_seating: 'yes',
      internet_access: 'wlan',
    },
  },
  {
    type: 'way',
    id: base + 1,
    center: { lat: 27.7149, lon: 85.3111 },
    tags: { amenity: 'cafe', name: `OSM Himalayan Java ${base}` },
  },
  // No name: skipped.
  { type: 'node', id: base + 2, lat: 27.71, lon: 85.31, tags: { amenity: 'restaurant' } },
];

describe('importing places from OpenStreetMap', () => {
  let h: Harness;
  const overpass = fakeOverpass(ELEMENTS);
  // The first server is always busy: imports must fall through to the next one.
  const busy = fakeOverpass([]);
  busy.setStatus(429);
  const saved = process.env['OVERPASS_URL'];

  beforeAll(async () => {
    process.env['OVERPASS_URL'] = `${await busy.start()},${await overpass.start()}`;
    h = await createHarness();
    await h.prisma.sector.update({ where: { slug: 'restaurants' }, data: { isActive: true } });
  });
  afterAll(async () => {
    await h.prisma.sector.update({ where: { slug: 'restaurants' }, data: { isActive: false } });
    await h.close();
    await overpass.stop();
    await busy.stop();
    if (saved === undefined) delete process.env['OVERPASS_URL'];
    else process.env['OVERPASS_URL'] = saved;
  });

  it('imports named places once, refreshes them on a rerun, and credits OpenStreetMap', async () => {
    const anon = new Client(h.app);
    const point = { lat: 27.715, lng: 85.312, radiusKm: 1, limit: 50 };
    const member = await signUpAndLogin(h, 'import-member');
    expect((await member.client.post('/admin/sectors/restaurants/import', point)).status).toBe(403);

    const admin = await platformAdmin(h, 'super_admin');
    expect((await admin.client.post('/admin/sectors/tours/import', point)).status).toBe(400);
    expect(
      (await admin.client.post('/admin/sectors/restaurants/import', { ...point, radiusKm: 50 }))
        .status,
    ).toBe(422);

    const first = await admin.client
      .post('/admin/sectors/restaurants/import', point)
      .then(expectStatus(200));
    expect(first.body.data).toEqual({ found: 3, created: 2, updated: 0, skipped: 1, radiusKm: 1 });
    expect(overpass.queries.at(-1)).toContain('around:1000,27.715,85.312');
    expect(overpass.queries.at(-1)).toContain('"amenity"~');

    const again = await admin.client
      .post('/admin/sectors/restaurants/import', point)
      .then(expectStatus(200));
    expect(again.body.data).toMatchObject({ created: 0, updated: 2 });

    const near = await anon
      .get(`/explore/restaurants/listings?lat=27.7155&lng=85.3123&radiusKm=1&q=${base}`)
      .then(expectStatus(200));
    expect(near.body.data).toHaveLength(2);
    const momo = near.body.data.find((l: { title: string }) => l.title.startsWith('OSM Momo'));
    expect(momo).toMatchObject({
      category: { slug: 'nepali' },
      organization: { slug: 'nearfeeds-directory' },
      area: 'Kathmandu',
    });
    const page = await anon.get(`/listings/${momo.id}`).then(expectStatus(200));
    expect(page.body.data).toMatchObject({
      source: 'osm',
      externalId: `node/${base}`,
      phone: '+97714412345',
      website: 'https://momocorner.example.com',
      openingHours: 'Mo-Su 09:00-21:00',
      features: expect.arrayContaining(['Wi-Fi', 'Outdoor seating']),
    });
    expect(page.body.data.description).toContain('OpenStreetMap contributors');
    const cafe = near.body.data.find((l: { title: string }) => l.title.startsWith('OSM Himalayan'));
    expect(cafe.category.slug).toBe('cafe');

    // A place a moderator took down is not brought back by the next import.
    await admin.client
      .post(`/admin/listings/${cafe.id}/decision`, { decision: 'rejected', reason: 'Closed down' })
      .then(expectStatus(204));
    const third = await admin.client
      .post('/admin/sectors/restaurants/import', point)
      .then(expectStatus(200));
    expect(third.body.data).toMatchObject({ created: 0, updated: 1, skipped: 2 });

    expect(busy.queries.length).toBeGreaterThan(0);

    overpass.setStatus(429);
    const down = await admin.client.post('/admin/sectors/restaurants/import', point);
    expect(down.status).toBe(502);
    expect(down.body).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    expect(down.body.detail).toMatch(/busy/);
  });

  it('imports places from a spreadsheet, shows them on the map and on the directory page', async () => {
    const anon = new Client(h.app);
    const admin = await platformAdmin(h, 'super_admin');
    const rows = [
      {
        name: `Sheet Bakery ${base}`,
        lat: 27.7161,
        lng: 85.3131,
        category: 'Cafe',
        city: 'Thamel',
        phone: '01-4412345',
        features: 'Wi-Fi; Takeaway',
      },
      { name: `Sheet Diner ${base}`, lat: 27.7163, lng: 85.3133, category: 'Unknown' },
    ];
    expect((await admin.client.post('/admin/sectors/tours/import-rows', { rows })).status).toBe(
      400,
    );
    expect(
      (await admin.client.post('/admin/sectors/restaurants/import-rows', { rows: [] })).status,
    ).toBe(422);

    const first = await admin.client
      .post('/admin/sectors/restaurants/import-rows', { rows })
      .then(expectStatus(200));
    expect(first.body.data).toMatchObject({ found: 2, created: 2, updated: 0, skipped: 0 });
    const again = await admin.client
      .post('/admin/sectors/restaurants/import-rows', { rows })
      .then(expectStatus(200));
    expect(again.body.data).toMatchObject({ created: 0, updated: 2 });

    const near = await anon
      .get(`/explore/restaurants/listings?lat=27.7162&lng=85.3132&radiusKm=1&q=Sheet`)
      .then(expectStatus(200));
    const bakery = near.body.data.find((l: { title: string }) => l.title === rows[0]!.name);
    expect(bakery).toMatchObject({
      category: { slug: 'cafe' },
      pin: { lat: 27.7161, lng: 85.3131 },
    });
    const diner = near.body.data.find((l: { title: string }) => l.title === rows[1]!.name);
    expect(diner.category.slug).toBe('other');
    const page = await anon.get(`/listings/${bakery.id}`).then(expectStatus(200));
    expect(page.body.data).toMatchObject({
      source: 'csv',
      phone: '014412345',
      features: ['Wi-Fi', 'Takeaway'],
    });

    const directory = await anon
      .get('/organizations/nearfeeds-directory/listings')
      .then(expectStatus(200));
    expect(directory.body.data.map((l: { id: string }) => l.id)).toContain(bakery.id);
  });
});
