import { randomUUID } from 'node:crypto';
import { inflateRawSync } from 'node:zlib';
import { BILLING_SETTINGS } from '@nearfeeds/constants';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SettingsService } from '../src/platform/settings.service';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

// Thamel; Patan is ~5 km away; Pokhara ~140 km.
const THAMEL = { lat: 27.71531, lng: 85.31234, label: 'Thamel, Kathmandu', countryCode: 'NP' };
const PATAN = { lat: 27.6727, lng: 85.3253, label: 'Patan, Lalitpur', countryCode: 'NP' };
const POKHARA = { lat: 28.2096, lng: 83.9856, label: 'Lakeside, Pokhara', countryCode: 'NP' };

const inDays = (d: number, h = 10) => {
  const t = new Date(Date.now() + d * 86_400_000);
  t.setUTCHours(h, 0, 0, 0);
  return t.toISOString();
};

const event = (extra: object = {}) => ({
  type: 'hackathon',
  title: `Valley Hack ${randomUUID().slice(0, 6)}`,
  description: 'Two days of building apps for local problems, with mentors and prizes.',
  audience: 'Students and developers who can code',
  team: [{ name: 'Asha Gurung', role: 'Lead organizer' }],
  venueName: 'Hub Hall',
  addressLine: 'Thamel Marg',
  place: THAMEL,
  startsAt: inDays(5),
  endsAt: inDays(6, 16),
  timezone: 'Asia/Kathmandu',
  entryFeeMinor: 50_000,
  currency: 'NPR',
  facilities: ['Wi-Fi', 'Food', 'Wi-Fi'],
  rules: 'Teams of up to four. Bring your own laptop.',
  contactPhone: '9801234567',
  formFields: [
    {
      key: 'team_name',
      label: 'Team name',
      type: 'text',
      required: true,
      options: [],
      help: null,
      showOnCard: false,
    },
    {
      key: 'tshirt',
      label: 'T-shirt size',
      type: 'choice',
      required: false,
      options: ['S', 'M', 'L'],
      help: null,
      showOnCard: false,
    },
  ],
  ...extra,
});

/** Reads one file out of an .xlsx (a zip). */
function readZip(buf: Buffer, name: string): string | null {
  let at = 0;
  while (at + 30 < buf.length && buf.readUInt32LE(at) === 0x04034b50) {
    const size = buf.readUInt32LE(at + 18);
    const nameLen = buf.readUInt16LE(at + 26);
    const n = buf.subarray(at + 30, at + 30 + nameLen).toString('utf8');
    const data = buf.subarray(at + 30 + nameLen, at + 30 + nameLen + size);
    if (n === name) return inflateRawSync(data).toString('utf8');
    at += 30 + nameLen + size;
  }
  return null;
}

describe('Events', () => {
  let h: Harness;
  let admin: Awaited<ReturnType<typeof platformAdmin>>;
  const overrides = new Map<string, unknown>();

  beforeAll(async () => {
    h = await createHarness();
    const settings = h.app.get(SettingsService);
    const real = settings.get.bind(settings);
    vi.spyOn(settings, 'get').mockImplementation(<T>(key: string, fallback: T) =>
      overrides.has(key) ? Promise.resolve(overrides.get(key) as T) : real(key, fallback),
    );
    admin = await platformAdmin(h, 'super_admin');
  });
  afterAll(async () => {
    await h.prisma.sector.update({ where: { slug: 'events' }, data: { isActive: false } });
    await h.close();
  });

  const open = (isActive: boolean) =>
    admin.client.patch('/admin/sectors/events', { isActive }).then(expectStatus(200));

  const charging = (on: boolean) => {
    for (const key of [
      BILLING_SETTINGS.CHARGING_ENABLED,
      BILLING_SETTINGS.PAYMENT_COLLECTION_ENABLED,
      BILLING_SETTINGS.REQUIRE_EVENT_HOSTING,
    ]) {
      overrides.set(key, on);
    }
  };

  it('is hidden until an admin opens it, and is its own kind of sector', async () => {
    await open(false);
    const anon = new Client(h.app);
    expect((await anon.get('/events')).status).toBe(404);
    expect((await anon.get('/sectors/events')).status).toBe(404);
    await open(true);
    const sector = await anon.get('/sectors/events').then(expectStatus(200));
    expect(sector.body.data).toMatchObject({ slug: 'events', kind: 'event' });
    expect((await anon.get('/events')).status).toBe(200);
  });

  it('reviews events from unverified organizers before anyone sees them', async () => {
    await open(true);
    charging(false);
    const host = await signUpAndLogin(h, 'event-host');
    const poster = await uploadDocument(
      host.client,
      { kind: 'event_poster', fileName: 'poster.png', contentType: 'image/png' },
      Buffer.from('fake png bytes'),
    );
    const bad = await host.client.post('/events', event({ endsAt: inDays(4) }));
    expect(bad.status).toBe(422);
    const created = await host.client
      .post('/events', event({ posterDocumentId: poster.id }))
      .then(expectStatus(201));
    const id = created.body.data.id as string;
    expect(created.body.data).toMatchObject({
      status: 'draft',
      facilities: ['Wi-Fi', 'Food'],
      canManage: true,
      posterUrl: `/api/v1/events/media/${poster.id}`,
    });
    const anon = new Client(h.app);
    expect((await anon.get(`/events/${id}`)).status).toBe(404);
    expect((await anon.get(`/events/media/${poster.id}`)).status).toBe(404);

    const submitted = await host.client.post(`/events/${id}/submit`).then(expectStatus(200));
    expect(submitted.body.data.status).toBe('pending_review');
    expect((await anon.get(`/events/${id}`)).status).toBe(404);

    const queue = await admin.client
      .get('/admin/events?status=pending_review')
      .then(expectStatus(200));
    const row = queue.body.data.find((e: { id: string }) => e.id === id);
    expect(row.organizer).toMatchObject({ userId: host.userId, verified: false });
    expect(queue.body.counts.pending_review).toBeGreaterThanOrEqual(1);

    expect(
      (await admin.client.post(`/admin/events/${id}/decision`, { action: 'reject' })).status,
    ).toBe(422);
    await admin.client
      .post(`/admin/events/${id}/decision`, { action: 'approve', verifyOrganizer: true })
      .then(expectStatus(200));
    const live = await anon.get(`/events/${id}`).then(expectStatus(200));
    expect(live.body.data).toMatchObject({
      status: 'published',
      canManage: false,
      me: null,
      host: { verified: true },
      posterDocumentId: null,
    });
    expect((await anon.get(`/events/media/${poster.id}`)).status).toBe(302);

    // Verified now: the next event goes straight live.
    const second = await host.client
      .post('/events', event({ place: PATAN }))
      .then(expectStatus(201));
    const live2 = await host.client
      .post(`/events/${second.body.data.id}/submit`)
      .then(expectStatus(200));
    expect(live2.body.data.status).toBe('published');

    const notes = await h.prisma.notification.findMany({
      where: { userId: host.userId, type: 'event.reviewed' },
    });
    expect(notes.length).toBeGreaterThanOrEqual(1);
  });

  it('finds events by distance, type, date window and price', async () => {
    await open(true);
    charging(false);
    const host = await signUpAndLogin(h, 'event-search');
    await h.prisma.eventOrganizer.create({ data: { userId: host.userId } });
    const tag = randomUUID().slice(0, 6);
    const make = async (extra: object) => {
      const res = await host.client
        .post('/events', event({ title: `Search ${tag} ${randomUUID().slice(0, 4)}`, ...extra }))
        .then(expectStatus(201));
      await host.client.post(`/events/${res.body.data.id}/submit`).then(expectStatus(200));
      return res.body.data.id as string;
    };
    const near = await make({ place: THAMEL, type: 'music', entryFeeMinor: 0 });
    const mid = await make({
      place: PATAN,
      type: 'sports',
      startsAt: inDays(20),
      endsAt: inDays(20, 14),
    });
    const far = await make({ place: POKHARA, type: 'music' });

    const anon = new Client(h.app);
    const ids = (res: { body: { data: { id: string }[] } }) => res.body.data.map((e) => e.id);
    const at = `lat=${THAMEL.lat}&lng=${THAMEL.lng}&q=${tag}`;
    const r2 = await anon.get(`/events?${at}&radiusKm=2`).then(expectStatus(200));
    expect(ids(r2)).toEqual([near]);
    expect(r2.body.data[0].distanceKm).toBeLessThan(1);
    const r10 = await anon.get(`/events?${at}&radiusKm=10`).then(expectStatus(200));
    expect(ids(r10).sort()).toEqual([near, mid].sort());
    const r200 = await anon.get(`/events?${at}&radiusKm=200&sort=nearest`).then(expectStatus(200));
    expect(ids(r200)).toEqual([near, mid, far]);
    const music = await anon.get(`/events?${at}&radiusKm=200&type=music`).then(expectStatus(200));
    expect(ids(music).sort()).toEqual([near, far].sort());
    const week = await anon
      .get(`/events?${at}&radiusKm=200&when=this_week`)
      .then(expectStatus(200));
    expect(ids(week)).not.toContain(mid);
    const free = await anon.get(`/events?${at}&radiusKm=200&free=true`).then(expectStatus(200));
    expect(ids(free)).toEqual([near]);
  });

  it('takes Joining, Interested and Not interested with the form, up to capacity', async () => {
    await open(true);
    charging(false);
    const host = await signUpAndLogin(h, 'event-cap');
    await h.prisma.eventOrganizer.create({ data: { userId: host.userId } });
    const res = await host.client.post('/events', event({ capacity: 1 })).then(expectStatus(201));
    const id = res.body.data.id as string;
    await host.client.post(`/events/${id}/submit`).then(expectStatus(200));

    const a = await signUpAndLogin(h, 'event-a');
    const b = await signUpAndLogin(h, 'event-b');
    const anon = new Client(h.app);
    expect((await anon.put(`/events/${id}/response`, { response: 'going' })).status).toBe(401);
    expect((await host.client.put(`/events/${id}/response`, { response: 'going' })).status).toBe(
      409,
    );

    const noTeam = await a.client.put(`/events/${id}/response`, {
      response: 'going',
      phone: '9812345678',
      answers: {},
    });
    expect(noTeam.status).toBe(422);
    expect(JSON.stringify(noTeam.body)).toContain('Team name');
    const noContact = await a.client.put(`/events/${id}/response`, {
      response: 'going',
      answers: { team_name: 'Yaks' },
    });
    expect(noContact.status).toBe(422);

    const joined = await a.client
      .put(`/events/${id}/response`, {
        response: 'going',
        fullName: 'Anisha Tamang',
        phone: '9812345678',
        answers: { team_name: '=Yaks', tshirt: 'M', unknown: 'dropped' },
      })
      .then(expectStatus(200));
    expect(joined.body.data).toMatchObject({
      goingCount: 1,
      full: true,
      me: { response: 'going', answers: { team_name: '=Yaks', tshirt: 'M' } },
    });

    const full = await b.client.put(`/events/${id}/response`, {
      response: 'going',
      email: 'b@example.com',
      answers: { team_name: 'Lions' },
    });
    expect(full.status).toBe(409);
    await b.client
      .put(`/events/${id}/response`, {
        response: 'interested',
        email: 'b@example.com',
        answers: { team_name: 'Lions' },
      })
      .then(expectStatus(200));

    // Not interested keeps no details.
    const c = await signUpAndLogin(h, 'event-c');
    await c.client
      .put(`/events/${id}/response`, { response: 'not_interested', phone: '9811111111' })
      .then(expectStatus(200));
    const kept = await h.prisma.eventAttendee.findFirstOrThrow({
      where: { eventId: id, userId: c.userId },
    });
    expect(kept.phone).toBeNull();

    // Strangers cannot see the list; the organizer can, and export it.
    expect((await b.client.get(`/events/${id}/participants`)).status).toBe(404);
    const list = await host.client.get(`/events/${id}/participants`).then(expectStatus(200));
    expect(list.body.counts).toMatchObject({ going: 1, interested: 1, notInterested: 1 });
    expect(list.body.data.map((p: { fullName: string }) => p.fullName)).toEqual([
      'Anisha Tamang',
      expect.stringContaining('event-b'),
    ]);
    const first = list.body.data[0];
    await host.client
      .patch(`/events/${id}/participants/${first.id}`, { attended: true })
      .then(expectStatus(204));

    const exported = await host.client
      .download(`/events/${id}/participants/export`)
      .then(expectStatus(200));
    expect(exported.headers['content-type']).toContain('spreadsheetml');
    expect(exported.headers['content-disposition']).toMatch(/attachment; filename=".+\.xlsx"/);
    const sheet = readZip(exported.body as Buffer, 'xl/worksheets/sheet1.xml');
    expect(sheet).toContain('Team name');
    expect(sheet).toContain('Anisha Tamang');
    expect(sheet).toContain("'=Yaks");
    expect(sheet).toContain('9812345678');
    const audit = await h.prisma.auditLog.count({
      where: { action: 'event.participants_exported', targetId: id },
    });
    expect(audit).toBe(1);

    // Closing sign-ups keeps people on the list but stops new ones.
    await host.client.patch(`/events/${id}/registration`, { open: false }).then(expectStatus(200));
    const d = await signUpAndLogin(h, 'event-d');
    const closed = await d.client.put(`/events/${id}/response`, {
      response: 'interested',
      phone: '9822222222',
      answers: { team_name: 'Late' },
    });
    expect(closed.status).toBe(409);

    // Cancelling tells everyone who signed up.
    await host.client
      .post(`/events/${id}/cancel`, { reason: 'The venue flooded, sorry everyone.' })
      .then(expectStatus(200));
    const told = await h.prisma.notification.count({
      where: { type: 'event.cancelled', userId: { in: [a.userId, b.userId] } },
    });
    expect(told).toBe(2);
    const mine = await a.client.get('/events/responses/mine').then(expectStatus(200));
    expect(mine.body.data.find((e: { id: string }) => e.id === id)).toMatchObject({
      status: 'cancelled',
      myResponse: 'going',
    });
  });

  it('charges the hosting fee once charging is on, and releases the event when paid', async () => {
    await open(true);
    charging(true);
    const host = await signUpAndLogin(h, 'event-pay');
    const res = await host.client.post('/events', event()).then(expectStatus(201));
    const id = res.body.data.id as string;
    const held = await host.client.post(`/events/${id}/submit`).then(expectStatus(200));
    expect(held.body.data).toMatchObject({
      status: 'awaiting_payment',
      hostingFee: { required: true, priceMinor: 30_000 },
    });

    const order = await host.client
      .post(`/events/${id}/checkout`, { idempotencyKey: randomUUID() })
      .then(expectStatus(201));
    expect(order.body.data).toMatchObject({
      kind: 'event_hosting',
      subtotalMinor: 30_000,
      targetType: 'event',
      targetId: id,
      organizationId: null,
    });
    const orderId = order.body.data.id as string;
    // Someone else cannot see or pay it.
    const other = await signUpAndLogin(h, 'event-other');
    expect((await other.client.get(`/me/billing/orders/${orderId}`)).status).toBe(404);
    const wallet = await host.client.post(`/me/billing/orders/${orderId}/pay`, {
      method: 'wallet',
    });
    expect(wallet.status).toBe(400);

    await admin.client
      .patch('/admin/billing/gateways/bank_transfer', {
        enabled: true,
        publicConfig: {
          bankName: 'Test Bank',
          accountName: 'NearFeeds',
          accountNumber: '0011',
          requireReceipt: 'no',
        },
      })
      .then(expectStatus(200));
    const sent = await host.client
      .post(`/me/billing/orders/${orderId}/pay`, {
        method: 'bank_transfer',
        payerReference: `NIBL-${randomUUID().slice(0, 8)}`,
      })
      .then(expectStatus(200));
    expect(sent.body.data.order.status).toBe('awaiting_verification');
    await admin.client
      .post(`/admin/billing/orders/${orderId}/decision`, { decision: 'approve' })
      .then(expectStatus(200));

    const after = await host.client.get(`/events/${id}/manage`).then(expectStatus(200));
    expect(after.body.data).toMatchObject({
      status: 'pending_review',
      hostingFee: { required: false },
    });
    expect(after.body.data.paidAt).toBeTruthy();
    charging(false);
  });

  it('lets admins remove and restore, and verify or revoke organizers', async () => {
    await open(true);
    charging(false);
    const host = await signUpAndLogin(h, 'event-admin');
    await admin.client
      .post(`/admin/events/organizers/${host.userId}`, { action: 'verify', note: 'Known club' })
      .then(expectStatus(200));
    const res = await host.client.post('/events', event()).then(expectStatus(201));
    const id = res.body.data.id as string;
    await host.client.post(`/events/${id}/submit`).then(expectStatus(200));
    await admin.client
      .post(`/admin/events/${id}/decision`, { action: 'remove', reason: 'Duplicate event.' })
      .then(expectStatus(200));
    expect((await new Client(h.app).get(`/events/${id}`)).status).toBe(404);
    await admin.client
      .post(`/admin/events/${id}/decision`, { action: 'restore' })
      .then(expectStatus(200));
    expect((await new Client(h.app).get(`/events/${id}`)).status).toBe(200);

    const organizers = await admin.client
      .post(`/admin/events/organizers/${host.userId}`, { action: 'revoke' })
      .then(expectStatus(200));
    expect(
      organizers.body.data.find((o: { userId: string }) => o.userId === host.userId),
    ).toMatchObject({ status: 'revoked', events: 1 });
    // Not trusted any more: an edit to the live event sends it back to review.
    const edited = await host.client
      .put(`/events/${id}`, event({ title: 'Changed title for review' }))
      .then(expectStatus(200));
    expect(edited.body.data.status).toBe('pending_review');

    const member = await signUpAndLogin(h, 'event-not-admin');
    expect((await member.client.get('/admin/events')).status).toBe(403);
  });
});
