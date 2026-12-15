import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

const MP4 = Buffer.from('\x00\x00\x00\x18ftypmp42 fake video bytes for tests');

describe('Earn', () => {
  let h: Harness;
  beforeAll(async () => {
    h = await createHarness();
  });
  afterAll(async () => {
    await h.prisma.sector.update({ where: { slug: 'earn' }, data: { isActive: false } });
    await h.close();
  });

  const open = async (isActive: boolean) => {
    const admin = await platformAdmin(h, 'super_admin');
    await admin.client.patch('/admin/sectors/earn', { isActive }).then(expectStatus(200));
    return admin;
  };

  const video = (client: Client) =>
    uploadDocument(
      client,
      { kind: 'reel_video', fileName: 'clip.mp4', contentType: 'video/mp4' },
      MP4,
    );

  const postReel = async (client: Client, caption = 'Sunrise over the hills') => {
    const doc = await video(client);
    const res = await client
      .post('/earn/reels', { videoDocumentId: doc.id, caption })
      .then(expectStatus(201));
    return res.body.data as { id: string };
  };

  /** Backdates a watch session so tests need not wait the real ten seconds. */
  const age = (viewId: string, ms: number) =>
    h.prisma.reelView.update({
      where: { id: viewId },
      data: { startedAt: new Date(Date.now() - ms) },
    });

  it('stays hidden until an admin opens it, as a media sector', async () => {
    await open(false);
    const member = await signUpAndLogin(h, 'earn-closed');
    expect((await member.client.get('/earn/reels')).status).toBe(404);
    await open(true);
    const sector = await new Client(h.app).get('/sectors/earn').then(expectStatus(200));
    expect(sector.body.data).toMatchObject({ slug: 'earn', kind: 'media' });
    expect((await new Client(h.app).get('/earn/reels')).status).toBe(401);
    await member.client.get('/earn/reels').then(expectStatus(200));
  });

  it('posts reels and lets people like, comment, repost and report them', async () => {
    await open(true);
    const author = await signUpAndLogin(h, 'earn-author');
    const fan = await signUpAndLogin(h, 'earn-fan');
    const reel = await postReel(author.client);

    // Videos must be videos, and one upload makes one reel.
    const pdf = await uploadDocument(author.client, {
      kind: 'resume',
      fileName: 'cv.pdf',
      contentType: 'application/pdf',
    });
    expect((await author.client.post('/earn/reels', { videoDocumentId: pdf.id })).status).toBe(400);
    const reused = await h.prisma.reel.findUniqueOrThrow({ where: { id: reel.id } });
    expect(
      (await author.client.post('/earn/reels', { videoDocumentId: reused.videoDocumentId })).status,
    ).toBe(409);
    // Someone else's upload cannot be posted.
    expect(
      (await fan.client.post('/earn/reels', { videoDocumentId: reused.videoDocumentId })).status,
    ).toBe(400);

    const feed = await fan.client.get('/earn/reels').then(expectStatus(200));
    const item = feed.body.data.find((r: { id: string }) => r.id === reel.id);
    expect(item).toMatchObject({
      caption: 'Sunrise over the hills',
      liked: false,
      mine: false,
      sponsored: null,
      videoUrl: `/api/v1/earn/reels/${reel.id}/video`,
    });
    const video = await fan.client.get(`/earn/reels/${reel.id}/video`);
    expect(video.status).toBe(302);

    const liked = await fan.client.post(`/earn/reels/${reel.id}/like`).then(expectStatus(200));
    expect(liked.body.data).toMatchObject({ liked: true, counts: { likes: 1 } });
    // Liking twice counts once.
    await fan.client.post(`/earn/reels/${reel.id}/like`).then(expectStatus(200));
    const unliked = await fan.client.delete(`/earn/reels/${reel.id}/like`).then(expectStatus(200));
    expect(unliked.body.data).toMatchObject({ liked: false, counts: { likes: 0 } });

    const c = await fan.client
      .post(`/earn/reels/${reel.id}/comments`, { body: 'Beautiful light!' })
      .then(expectStatus(201));
    const comments = await author.client
      .get(`/earn/reels/${reel.id}/comments`)
      .then(expectStatus(200));
    expect(comments.body.data[0]).toMatchObject({ body: 'Beautiful light!', canDelete: true });
    const note = await h.prisma.notification.findFirst({
      where: { userId: author.userId, type: 'reel.comment' },
    });
    expect(note?.link).toBe(`/earn/r/${reel.id}`);
    await author.client.delete(`/earn/comments/${c.body.data.id}`).then(expectStatus(204));
    const after = await fan.client.get(`/earn/reels/${reel.id}`).then(expectStatus(200));
    expect(after.body.data.counts.comments).toBe(0);

    expect((await author.client.post(`/earn/reels/${reel.id}/repost`)).status).toBe(400);
    await fan.client.post(`/earn/reels/${reel.id}/repost`).then(expectStatus(200));
    const mine = await fan.client.get('/earn/me').then(expectStatus(200));
    expect(mine.body.data.reposts.map((r: { id: string }) => r.id)).toContain(reel.id);

    // Three reports hide a reel until a moderator looks; a moderator can restore it.
    for (const label of ['r1', 'r2', 'r3']) {
      const reporter = await signUpAndLogin(h, `earn-${label}`);
      await reporter.client
        .post(`/earn/reels/${reel.id}/report`, { reason: 'spam' })
        .then(expectStatus(204));
    }
    expect((await h.prisma.reel.findUniqueOrThrow({ where: { id: reel.id } })).status).toBe(
      'hidden',
    );
    expect((await fan.client.get(`/earn/reels/${reel.id}`)).status).toBe(404);
    const mod = await platformAdmin(h, 'super_admin');
    const reports = await mod.client.get('/admin/earn/reports').then(expectStatus(200));
    expect(reports.body.data.some((r: { id: string }) => r.id === reel.id)).toBe(true);
    await mod.client
      .post(`/admin/earn/reels/${reel.id}/decision`, { decision: 'restore' })
      .then(expectStatus(200));
    await fan.client.get(`/earn/reels/${reel.id}`).then(expectStatus(200));
  });

  it('hides reels from people who blocked each other', async () => {
    await open(true);
    const a = await signUpAndLogin(h, 'earn-block-a');
    const b = await signUpAndLogin(h, 'earn-block-b');
    const reel = await postReel(a.client, 'Blocked people should not see this');
    await b.client.post(`/people/${a.userId}/block`).catch(() => undefined);
    await h.prisma.userBlock.upsert({
      where: { blockerUserId_blockedUserId: { blockerUserId: b.userId, blockedUserId: a.userId } },
      create: { blockerUserId: b.userId, blockedUserId: a.userId },
      update: {},
    });
    const feed = await b.client.get('/earn/reels').then(expectStatus(200));
    expect(feed.body.data.some((r: { id: string }) => r.id === reel.id)).toBe(false);
    expect((await b.client.get(`/earn/reels/${reel.id}`)).status).toBe(404);
  });

  it('shares a reel to direct messages', async () => {
    await open(true);
    const sender = await signUpAndLogin(h, 'earn-share-from');
    const friend = await signUpAndLogin(h, 'earn-share-to');
    const reel = await postReel(sender.client, 'Look at this');
    const shared = await sender.client
      .post(`/earn/reels/${reel.id}/share`, {
        userIds: [friend.userId, randomUUID()],
        note: 'Thought of you',
      })
      .then(expectStatus(200));
    expect(shared.body.data).toMatchObject({ sent: 1, failed: [expect.any(String)] });
    const msg = await h.prisma.message.findFirstOrThrow({
      where: { senderUserId: sender.userId },
      orderBy: { createdAt: 'desc' },
    });
    expect(msg.body).toContain('Thought of you');
    expect(msg.body).toContain(`/earn/r/${reel.id}`);
    const after = await sender.client.get(`/earn/reels/${reel.id}`).then(expectStatus(200));
    expect(after.body.data.counts.shares).toBe(1);
  });

  it('runs sponsored reels only after review and pays each watcher once, by the server clock', async () => {
    const admin = await open(true);
    const owner = await signUpAndLogin(h, 'earn-org');
    const org = await owner.client
      .post('/orgs', { name: `Earn Cafe ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const doc = await video(owner.client);
    const created = await owner.client
      .post(`/orgs/${orgId}/ads`, {
        videoDocumentId: doc.id,
        caption: 'Two coffees for one this week',
        linkUrl: 'https://example.com/offer',
        linkLabel: 'See the offer',
        rewardPoints: 5,
        maxViews: 10,
      })
      .then(expectStatus(201));
    const ad = created.body.data as { id: string; reel: { id: string } };
    expect(created.body.data).toMatchObject({ status: 'pending', budgetPoints: 50 });

    // Strangers cannot see or manage the organization's ads.
    const stranger = await signUpAndLogin(h, 'earn-stranger');
    expect((await stranger.client.get(`/orgs/${orgId}/ads`)).status).toBe(404);
    // Pending ads are not in the feed and cannot be resumed by the organization.
    const viewer = await signUpAndLogin(h, 'earn-viewer');
    let feed = await viewer.client.get('/earn/reels').then(expectStatus(200));
    expect(feed.body.data.some((r: { id: string }) => r.id === ad.reel.id)).toBe(false);
    expect(
      (await owner.client.patch(`/orgs/${orgId}/ads/${ad.id}`, { status: 'active' })).status,
    ).toBe(400);

    await admin.client
      .post(`/admin/earn/ads/${ad.id}/decision`, { decision: 'approve' })
      .then(expectStatus(200));
    // Approving twice is refused.
    expect(
      (await admin.client.post(`/admin/earn/ads/${ad.id}/decision`, { decision: 'approve' }))
        .status,
    ).toBe(409);

    feed = await viewer.client.get('/earn/reels').then(expectStatus(200));
    const item = feed.body.data.find((r: { id: string }) => r.id === ad.reel.id);
    expect(item.sponsored).toMatchObject({ rewardPoints: 5, canEarn: true, rewarded: false });
    expect(item.organization).toMatchObject({ id: orgId });

    // Too soon by the server's clock: nothing paid, and the session stays claimable.
    const start = await viewer.client
      .post(`/earn/reels/${ad.reel.id}/views`)
      .then(expectStatus(201));
    const viewId = start.body.data.viewId as string;
    const early = await viewer.client
      .post(`/earn/views/${viewId}/complete`, { watchedMs: 60_000 })
      .then(expectStatus(200));
    expect(early.body.data).toMatchObject({ awarded: 0, reason: 'too_soon' });

    await age(viewId, 11_000);
    const paid = await viewer.client
      .post(`/earn/views/${viewId}/complete`, {})
      .then(expectStatus(200));
    expect(paid.body.data).toMatchObject({ awarded: 5, reason: 'rewarded', balance: 5 });

    // A second session for the same ad pays nothing.
    const again = await viewer.client
      .post(`/earn/reels/${ad.reel.id}/views`)
      .then(expectStatus(201));
    await age(again.body.data.viewId, 11_000);
    const twice = await viewer.client
      .post(`/earn/views/${again.body.data.viewId}/complete`, {})
      .then(expectStatus(200));
    expect(twice.body.data).toMatchObject({ awarded: 0, balance: 5 });

    // The organization's own team cannot farm their ad.
    const self = await owner.client.post(`/earn/reels/${ad.reel.id}/views`).then(expectStatus(201));
    await age(self.body.data.viewId, 11_000);
    const own = await owner.client
      .post(`/earn/views/${self.body.data.viewId}/complete`, {})
      .then(expectStatus(200));
    expect(own.body.data.awarded).toBe(0);

    // Someone else's session cannot be claimed.
    expect((await stranger.client.post(`/earn/views/${viewId}/complete`, {})).status).toBe(404);

    const points = await viewer.client.get('/earn/points').then(expectStatus(200));
    expect(points.body.data).toMatchObject({ balance: 5, today: 5, dailyCap: 200 });
    expect(points.body.data.entries[0]).toMatchObject({ delta: 5, reason: 'ad_view' });

    const ads = await owner.client.get(`/orgs/${orgId}/ads`).then(expectStatus(200));
    expect(ads.body.data[0]).toMatchObject({ status: 'active', paidViews: 1 });
    await owner.client
      .patch(`/orgs/${orgId}/ads/${ad.id}`, { status: 'paused' })
      .then(expectStatus(200));
    feed = await stranger.client.get('/earn/reels').then(expectStatus(200));
    expect(feed.body.data.some((r: { id: string }) => r.id === ad.reel.id)).toBe(false);
  });

  it('caps points per day and ends an ad when its budget is spent', async () => {
    const admin = await open(true);
    const owner = await signUpAndLogin(h, 'earn-budget');
    const org = await owner.client
      .post('/orgs', { name: `Budget Shop ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const doc = await video(owner.client);
    const ad = await owner.client
      .post(`/orgs/${orgId}/ads`, { videoDocumentId: doc.id, rewardPoints: 50, maxViews: 10 })
      .then(expectStatus(201));
    await admin.client
      .post(`/admin/earn/ads/${ad.body.data.id}/decision`, { decision: 'approve' })
      .then(expectStatus(200));
    await h.prisma.adCampaign.update({
      where: { id: ad.body.data.id },
      data: { paidViews: 9 },
    });

    const viewer = await signUpAndLogin(h, 'earn-capped');
    // 180 points already today: only 20 more fit under the 200 cap.
    await h.prisma.pointsEntry.create({
      data: { userId: viewer.userId, delta: 180, reason: 'ad_view' },
    });
    const v = await viewer.client
      .post(`/earn/reels/${ad.body.data.reel.id}/views`)
      .then(expectStatus(201));
    await age(v.body.data.viewId, 11_000);
    const res = await viewer.client
      .post(`/earn/views/${v.body.data.viewId}/complete`, {})
      .then(expectStatus(200));
    expect(res.body.data).toMatchObject({ awarded: 20, balance: 200 });
    const campaign = await h.prisma.adCampaign.findUniqueOrThrow({
      where: { id: ad.body.data.id },
    });
    expect(campaign).toMatchObject({ paidViews: 10, status: 'ended' });

    // Admins can correct a balance, with a reason, and it is audited.
    await admin.client
      .post(`/admin/earn/users/${viewer.userId}/points`, { delta: -50, note: 'Duplicate account' })
      .then(expectStatus(200));
    const after = await viewer.client.get('/earn/points').then(expectStatus(200));
    expect(after.body.data.balance).toBe(150);
  });
});
