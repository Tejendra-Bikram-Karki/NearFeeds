import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

const adultBirthDate = '1995-04-12';
// Thamel and Lazimpat, about 1.5 km apart; Pokhara is ~140 km away.
const THAMEL = { lat: 27.71531, lng: 85.31234, label: 'Thamel, Kathmandu', countryCode: 'NP' };
const LAZIMPAT = { lat: 27.72329, lng: 85.32321, label: 'Lazimpat, Kathmandu', countryCode: 'NP' };
const POKHARA = { lat: 28.2096, lng: 83.9856, label: 'Lakeside, Pokhara', countryCode: 'NP' };

const profile = (area: typeof THAMEL, extra: object = {}) => ({
  birthDate: adultBirthDate,
  bio: 'Morning walks before work, usually around the Garden of Dreams.',
  paces: ['steady', 'brisk'],
  times: ['early_morning', 'evening'],
  purposes: ['fitness', 'friendship'],
  area,
  safetyAccepted: true,
  ...extra,
});

describe('Walk Together', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.prisma.sector.update({ where: { slug: 'walk' }, data: { isActive: false } });
    await h.close();
  });

  const open = async (isActive: boolean) => {
    const admin = await platformAdmin(h, 'super_admin');
    await admin.client.patch('/admin/sectors/walk', { isActive }).then(expectStatus(200));
  };

  it('is hidden until an admin opens it, and is a people sector, not a business one', async () => {
    await open(false);
    const anon = new Client(h.app);
    expect((await anon.get('/sectors/walk')).status).toBe(404);
    const member = await signUpAndLogin(h, 'walk-closed');
    expect((await member.client.get('/walk/me')).status).toBe(404);
    expect((await member.client.put('/walk/me', profile(THAMEL))).status).toBe(404);

    await open(true);
    const sector = await anon.get('/sectors/walk').then(expectStatus(200));
    expect(sector.body.data).toMatchObject({ slug: 'walk', kind: 'people', name: 'Walk Together' });
    expect((await anon.get('/walk/me')).status).toBe(401);
    const me = await member.client.get('/walk/me').then(expectStatus(200));
    expect(me.body.data).toBeNull();
  });

  it('only lets adults join, needs the safety tips, and never stores the exact spot', async () => {
    await open(true);
    const { client, userId } = await signUpAndLogin(h, 'walk-join');
    const teen = new Date();
    teen.setUTCFullYear(teen.getUTCFullYear() - 17);
    const young = await client.put(
      '/walk/me',
      profile(THAMEL, { birthDate: teen.toISOString().slice(0, 10) }),
    );
    expect(young.status).toBe(422);
    expect(JSON.stringify(young.body)).toContain('18');
    expect((await client.put('/walk/me', profile(THAMEL, { safetyAccepted: false }))).status).toBe(
      422,
    );

    const saved = await client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    expect(saved.body.data).toMatchObject({
      areaLabel: 'Thamel, Kathmandu',
      status: 'active',
      ageBand: expect.stringMatching(/^\d/),
    });
    expect(JSON.stringify(saved.body)).not.toMatch(/"lat"|"lng"|27\.715|85\.312/);

    const [row] = await h.prisma.$queryRaw<{ m: number }[]>`
      SELECT ST_Distance(area_point, ST_SetSRID(ST_MakePoint(${THAMEL.lng}, ${THAMEL.lat}), 4326)::geography) AS m
      FROM social.walk_profiles WHERE user_id = ${userId}::uuid`;
    // Snapped to the ~1 km grid: never the exact point, never far from it.
    expect(row!.m).toBeGreaterThan(1);
    expect(row!.m).toBeLessThan(1000);
  });

  it('shows nearby walkers by first name and rough distance, then connects only when both say yes', async () => {
    await open(true);
    const asha = await signUpAndLogin(h, 'walk-asha');
    const bikash = await signUpAndLogin(h, 'walk-bikash');
    const far = await signUpAndLogin(h, 'walk-far');
    await asha.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    const pb = await bikash.client.put('/walk/me', profile(LAZIMPAT)).then(expectStatus(200));
    await far.client.put('/walk/me', profile(POKHARA)).then(expectStatus(200));

    const near = await asha.client.get('/walk/nearby?radiusKm=5').then(expectStatus(200));
    const names = near.body.data.map((w: { firstName: string }) => w.firstName);
    expect(names).toContain('Test');
    const b = near.body.data.find((w: { walkerId: string }) => w.walkerId === pb.body.data.id);
    expect(b).toMatchObject({ distance: 'Under 2 km', invite: { state: 'none' } });
    expect(near.body.data.some((w: { areaLabel: string }) => w.areaLabel.includes('Pokhara'))).toBe(
      false,
    );
    // No user ids, emails, exact ages or coordinates leak before connecting.
    const text = JSON.stringify(near.body);
    expect(text).not.toContain(bikash.userId);
    expect(text).not.toContain(bikash.email);
    expect(text).not.toMatch(/"lat"|"lng"|birthDate/);

    const filtered = await asha.client.get('/walk/nearby?radiusKm=5&pace=hiking');
    expect(filtered.body.data.some((w: { walkerId: string }) => w.walkerId === b.walkerId)).toBe(
      false,
    );

    // Invite: no chat yet, the invitee is notified.
    const sent = await asha.client
      .post('/walk/invites', { walkerId: b.walkerId, message: 'Evening walk at Narayanhiti?' })
      .then(expectStatus(201));
    expect(sent.body.data.state).toBe('invited');
    expect((await asha.client.post('/walk/invites', { walkerId: b.walkerId })).status).toBe(409);
    const inbox = await bikash.client.get('/walk/invites').then(expectStatus(200));
    expect(inbox.body.data.incoming).toHaveLength(1);
    expect(inbox.body.data.connections).toHaveLength(0);
    expect(JSON.stringify(inbox.body)).not.toContain(asha.userId);
    const conversations = await h.prisma.conversation.count({
      where: { members: { some: { userId: asha.userId } } },
    });
    expect(conversations).toBe(0);
    const notes = await h.prisma.notification.findMany({
      where: { userId: bikash.userId, type: 'walk.invite' },
    });
    expect(notes).toHaveLength(1);

    // Only the invitee can accept; the sender cannot accept their own.
    const inviteId = inbox.body.data.incoming[0].id;
    expect((await asha.client.post(`/walk/invites/${inviteId}`, { action: 'accept' })).status).toBe(
      403,
    );
    const accepted = await bikash.client
      .post(`/walk/invites/${inviteId}`, { action: 'accept' })
      .then(expectStatus(200));
    expect(accepted.body.data).toMatchObject({ state: 'connected' });
    const conversationId = accepted.body.data.conversationId as string;

    // The chat is in both inboxes (not message requests), opening with the invite note.
    for (const who of [asha, bikash]) {
      const list = await who.client.get('/me/conversations?box=inbox').then(expectStatus(200));
      expect(list.body.data.map((c: { id: string }) => c.id)).toContain(conversationId);
    }
    const thread = await bikash.client
      .get(`/me/conversations/${conversationId}/messages`)
      .then(expectStatus(200));
    expect(JSON.stringify(thread.body)).toContain('Evening walk at Narayanhiti?');
    const connections = await asha.client.get('/walk/invites').then(expectStatus(200));
    expect(connections.body.data.connections[0]).toMatchObject({ conversationId });
    expect((await asha.client.post('/walk/invites', { walkerId: b.walkerId })).status).toBe(409);
  });

  it('turns two invites into a match, and lets people decline, withdraw, pause and leave', async () => {
    await open(true);
    const a = await signUpAndLogin(h, 'walk-mutual-a');
    const b = await signUpAndLogin(h, 'walk-mutual-b');
    const c = await signUpAndLogin(h, 'walk-mutual-c');
    const pa = await a.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    const pb = await b.client.put('/walk/me', profile(LAZIMPAT)).then(expectStatus(200));
    const pc = await c.client.put('/walk/me', profile(LAZIMPAT)).then(expectStatus(200));

    await a.client.post('/walk/invites', { walkerId: pb.body.data.id }).then(expectStatus(201));
    const back = await b.client
      .post('/walk/invites', { walkerId: pa.body.data.id })
      .then(expectStatus(201));
    expect(back.body.data.state).toBe('connected');

    const toC = await a.client
      .post('/walk/invites', { walkerId: pc.body.data.id })
      .then(expectStatus(201));
    const withdrawn = await a.client
      .post(`/walk/invites/${toC.body.data.id}`, { action: 'cancel' })
      .then(expectStatus(200));
    expect(withdrawn.body.data.state).toBe('cancelled');
    const again = await a.client
      .post('/walk/invites', { walkerId: pc.body.data.id })
      .then(expectStatus(201));
    await c.client
      .post(`/walk/invites/${again.body.data.id}`, { action: 'decline' })
      .then(expectStatus(200));
    expect((await a.client.get('/walk/invites')).body.data.outgoing).toHaveLength(0);

    // Paused walkers vanish from search and cannot be invited.
    await c.client.patch('/walk/me/status', { status: 'paused' }).then(expectStatus(200));
    const near = await a.client.get('/walk/nearby?radiusKm=5').then(expectStatus(200));
    expect(near.body.data.some((w: { walkerId: string }) => w.walkerId === pc.body.data.id)).toBe(
      false,
    );
    expect((await a.client.post('/walk/invites', { walkerId: pc.body.data.id })).status).toBe(403);

    await c.client.delete('/walk/me').then(expectStatus(204));
    expect((await c.client.get('/walk/me')).body.data).toBeNull();
  });

  it('blocks and reports hide people both ways; moderators review, suspend and restore', async () => {
    await open(true);
    const victim = await signUpAndLogin(h, 'walk-victim');
    const creep = await signUpAndLogin(h, 'walk-creep');
    const other = await signUpAndLogin(h, 'walk-other');
    await victim.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    const pc = await creep.client.put('/walk/me', profile(LAZIMPAT)).then(expectStatus(200));
    const pv = (await victim.client.get('/walk/me')).body.data;
    await other.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));

    await creep.client.post('/walk/invites', { walkerId: pv.id }).then(expectStatus(201));
    await victim.client
      .post('/walk/reports', {
        walkerId: pc.body.data.id,
        reason: 'harassment',
        details: 'Kept messaging after I said no.',
      })
      .then(expectStatus(204));

    // Reported and blocked: gone from each other's lists, pending invites cancelled.
    const vNear = await victim.client.get('/walk/nearby?radiusKm=5');
    expect(vNear.body.data.some((w: { walkerId: string }) => w.walkerId === pc.body.data.id)).toBe(
      false,
    );
    const cNear = await creep.client.get('/walk/nearby?radiusKm=5');
    expect(cNear.body.data.some((w: { walkerId: string }) => w.walkerId === pv.id)).toBe(false);
    expect((await victim.client.get('/walk/invites')).body.data.incoming).toHaveLength(0);
    expect((await creep.client.post('/walk/invites', { walkerId: pv.id })).status).toBe(403);

    // Members cannot see the moderation queue.
    expect((await other.client.get('/admin/walk/reports')).status).toBe(403);

    const mod = await platformAdmin(h, 'super_admin');
    const queue = await mod.client.get('/admin/walk/reports').then(expectStatus(200));
    const group = queue.body.data.find(
      (g: { walker: { id: string } }) => g.walker.id === creep.userId,
    );
    expect(group.reports[0]).toMatchObject({ reason: 'harassment' });

    await mod.client
      .post(`/admin/walk/walkers/${creep.userId}/decision`, {
        action: 'suspend',
        reason: 'Harassment reports',
      })
      .then(expectStatus(204));
    const me = await creep.client.get('/walk/me').then(expectStatus(200));
    expect(me.body.data).toMatchObject({ status: 'suspended', statusReason: 'Harassment reports' });
    expect((await creep.client.patch('/walk/me/status', { status: 'active' })).status).toBe(403);
    expect((await creep.client.delete('/walk/me')).status).toBe(403);
    const otherNear = await other.client.get('/walk/nearby?radiusKm=5');
    expect(
      otherNear.body.data.some((w: { walkerId: string }) => w.walkerId === pc.body.data.id),
    ).toBe(false);
    const audit = await h.prisma.auditLog.findFirst({
      where: { action: 'walk.profile_suspended', targetId: creep.userId },
    });
    expect(audit).not.toBeNull();

    await mod.client
      .post(`/admin/walk/walkers/${creep.userId}/decision`, { action: 'restore' })
      .then(expectStatus(204));
    expect((await creep.client.get('/walk/me')).body.data.status).toBe('active');
  });

  it('pauses a walker at once when reported as under 18', async () => {
    await open(true);
    const reporter = await signUpAndLogin(h, 'walk-reporter');
    const reported = await signUpAndLogin(h, 'walk-young');
    await reporter.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    const p = await reported.client.put('/walk/me', profile(THAMEL)).then(expectStatus(200));
    await reporter.client
      .post('/walk/reports', { walkerId: p.body.data.id, reason: 'underage', block: false })
      .then(expectStatus(204));
    expect((await reported.client.get('/walk/me')).body.data.status).toBe('suspended');
  });
});
