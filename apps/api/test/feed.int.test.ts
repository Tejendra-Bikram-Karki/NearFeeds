import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

/** Thamel (Kathmandu) and Pokhara are about 140 km apart. */
const THAMEL_POINT = { lat: 27.7153, lng: 85.3123 };

describe('nearby feed', () => {
  let h: Harness;
  let thamel: string;
  let pokhara: string;

  beforeAll(async () => {
    h = await createHarness();
    const find = (name: string) =>
      h.prisma.locality.findFirstOrThrow({ where: { name } }).then((l) => l.id);
    thamel = await find('Thamel');
    pokhara = await find('Pokhara');
  });

  afterAll(async () => {
    await h.close();
  });

  it('shows posts near a place, newest first, with rounded distances only', async () => {
    const tag = randomUUID().slice(0, 8);
    const author = await signUpAndLogin(h, 'feed-author');
    const near = await author.client
      .post('/feed/posts', {
        kind: 'hiring',
        body: `Need a cashier in Thamel ${tag}`,
        localityId: thamel,
      })
      .then(expectStatus(201));
    expect(near.body.data).toMatchObject({
      kind: 'hiring',
      area: { name: 'Thamel', district: 'Kathmandu' },
      mine: true,
      reactionCount: 0,
    });
    await author.client
      .post('/feed/posts', {
        kind: 'question',
        body: `Pokhara salaries? ${tag}`,
        localityId: pokhara,
      })
      .then(expectStatus(201));

    const reader = await signUpAndLogin(h, 'feed-reader');
    const nearby = await reader.client
      .get(`/feed?lat=${THAMEL_POINT.lat}&lng=${THAMEL_POINT.lng}&radiusKm=25`)
      .then(expectStatus(200));
    const mineHere = nearby.body.data.filter((p: { body: string }) => p.body.includes(tag));
    expect(mineHere).toHaveLength(1);
    expect(mineHere[0]).toMatchObject({ kind: 'hiring', mine: false, distanceKm: 1 });
    expect(JSON.stringify(mineHere[0])).not.toContain('27.7');

    const everywhere = await reader.client
      .get(`/feed?authorId=${author.userId}`)
      .then(expectStatus(200));
    expect(everywhere.body.data.map((p: { kind: string }) => p.kind)).toEqual([
      'question',
      'hiring',
    ]);
    expect(everywhere.body.data[0].distanceKm).toBeNull();

    const questions = await reader.client
      .get(`/feed?authorId=${author.userId}&kind=question`)
      .then(expectStatus(200));
    expect(questions.body.data).toHaveLength(1);

    // Signed-out visitors cannot read the feed.
    expect((await new Client(h.app).get('/feed')).status).toBe(401);
    // Unknown areas and empty posts are refused.
    expect(
      (
        await author.client.post('/feed/posts', {
          kind: 'update',
          body: 'x',
          localityId: randomUUID(),
        })
      ).status,
    ).toBe(404);
    expect(
      (await author.client.post('/feed/posts', { kind: 'update', body: '   ', localityId: thamel }))
        .status,
    ).toBe(422);
  });

  it('counts one reaction per person, notifies the author of comments, and lets authors tidy up', async () => {
    const author = await signUpAndLogin(h, 'feed-owner');
    const fan = await signUpAndLogin(h, 'feed-fan');
    const post = await author.client
      .post('/feed/posts', {
        kind: 'update',
        body: 'Opened a new bakery in Thamel!',
        localityId: thamel,
      })
      .then(expectStatus(201));
    const id = post.body.data.id as string;

    await fan.client.put(`/feed/posts/${id}/reaction`, { type: 'like' }).then(expectStatus(200));
    const changed = await fan.client
      .put(`/feed/posts/${id}/reaction`, { type: 'celebrate' })
      .then(expectStatus(200));
    expect(changed.body.data).toMatchObject({
      reactionCount: 1,
      myReaction: 'celebrate',
      reactions: [{ type: 'celebrate', count: 1 }],
    });
    const cleared = await fan.client.delete(`/feed/posts/${id}/reaction`).then(expectStatus(200));
    expect(cleared.body.data).toMatchObject({ reactionCount: 0, myReaction: null });

    const comment = await fan.client
      .post(`/feed/posts/${id}/comments`, { body: 'Congratulations! Are you hiring?' })
      .then(expectStatus(201));
    await author.client
      .post(`/feed/posts/${id}/comments`, { body: 'Yes, a baker. Send me a message.' })
      .then(expectStatus(201));
    const list = await fan.client.get(`/feed/posts/${id}/comments`).then(expectStatus(200));
    expect(list.body.data.map((c: { canDelete: boolean }) => c.canDelete)).toEqual([true, false]);
    expect((await fan.client.get(`/feed/posts/${id}`)).body.data.commentCount).toBe(2);

    const note = await h.prisma.notification.findFirstOrThrow({
      where: { userId: author.userId, type: 'post.comment' },
    });
    expect(note).toMatchObject({ link: `/feed/${id}`, emailStatus: 'skipped' });
    // Your own comment does not notify you.
    expect(
      await h.prisma.notification.count({ where: { userId: author.userId, type: 'post.comment' } }),
    ).toBe(1);

    // The post's author can remove a comment on their post; others cannot touch the post.
    await author.client
      .delete(`/feed/posts/${id}/comments/${comment.body.data.id}`)
      .then(expectStatus(204));
    expect((await fan.client.delete(`/feed/posts/${id}`)).status).toBe(403);

    // Reports are kept once per person; you cannot report yourself.
    await fan.client
      .post(`/feed/posts/${id}/report`, { reason: 'Spam link' })
      .then(expectStatus(204));
    await fan.client
      .post(`/feed/posts/${id}/report`, { reason: 'Spam link' })
      .then(expectStatus(204));
    expect(await h.prisma.postReport.count({ where: { postId: id } })).toBe(1);
    expect((await author.client.post(`/feed/posts/${id}/report`, { reason: 'Mine' })).status).toBe(
      409,
    );

    await author.client.delete(`/feed/posts/${id}`).then(expectStatus(204));
    expect((await fan.client.get(`/feed/posts/${id}`)).status).toBe(404);
  });

  it('hides removed posts and posts by disabled accounts', async () => {
    const author = await signUpAndLogin(h, 'feed-hidden');
    const reader = await signUpAndLogin(h, 'feed-hidden-reader');
    const a = await author.client
      .post('/feed/posts', { kind: 'update', body: 'First', localityId: thamel })
      .then(expectStatus(201));
    await author.client
      .post('/feed/posts', { kind: 'update', body: 'Second', localityId: thamel })
      .then(expectStatus(201));
    await h.prisma.post.update({
      where: { id: a.body.data.id },
      data: { status: 'removed', removedReason: 'Spam' },
    });
    const visible = await reader.client
      .get(`/feed?authorId=${author.userId}`)
      .then(expectStatus(200));
    expect(visible.body.data.map((p: { body: string }) => p.body)).toEqual(['Second']);

    await h.prisma.user.update({
      where: { id: author.userId },
      data: { status: 'disabled', disabledAt: new Date(), disabledReason: 'Test' },
    });
    const none = await reader.client.get(`/feed?authorId=${author.userId}`).then(expectStatus(200));
    expect(none.body.data).toHaveLength(0);
  });

  it('lets moderators review reported posts, remove them with a reason, or keep them', async () => {
    const author = await signUpAndLogin(h, 'feed-reported');
    const a = await signUpAndLogin(h, 'feed-reporter-a');
    const b = await signUpAndLogin(h, 'feed-reporter-b');
    const bad = await author.client
      .post('/feed/posts', {
        kind: 'hiring',
        body: 'Pay a fee to get a job abroad!',
        localityId: thamel,
      })
      .then(expectStatus(201));
    const fine = await author.client
      .post('/feed/posts', {
        kind: 'update',
        body: 'Our shop is open on Saturday.',
        localityId: thamel,
      })
      .then(expectStatus(201));
    for (const r of [a, b]) {
      await r.client
        .post(`/feed/posts/${bad.body.data.id}/report`, { reason: 'Scam or fake job' })
        .then(expectStatus(204));
    }
    await a.client
      .post(`/feed/posts/${fine.body.data.id}/report`, { reason: 'Other' })
      .then(expectStatus(204));

    // Ordinary members cannot see the queue.
    expect((await a.client.get('/admin/feed/reports')).status).toBe(403);

    const mod = await platformAdmin(h, 'content_moderator');
    const overview = await mod.client.get('/admin/overview').then(expectStatus(200));
    expect(overview.body.data.posts.reported).toBeGreaterThanOrEqual(2);
    const queue = await mod.client.get('/admin/feed/reports').then(expectStatus(200));
    const item = queue.body.data.find((p: { id: string }) => p.id === bad.body.data.id);
    expect(item).toMatchObject({ reportCount: 2, area: 'Thamel, Kathmandu', status: 'published' });

    expect(
      (
        await mod.client.post(`/admin/feed/posts/${bad.body.data.id}/decision`, {
          action: 'remove',
        })
      ).status,
    ).toBe(422);
    await mod.client
      .post(`/admin/feed/posts/${bad.body.data.id}/decision`, {
        action: 'remove',
        reason: 'Asking for money to get a job is not allowed.',
      })
      .then(expectStatus(204));
    await mod.client
      .post(`/admin/feed/posts/${fine.body.data.id}/decision`, { action: 'keep' })
      .then(expectStatus(204));

    expect((await a.client.get(`/feed/posts/${bad.body.data.id}`)).status).toBe(404);
    expect((await a.client.get(`/feed/posts/${fine.body.data.id}`)).status).toBe(200);
    const note = await h.prisma.notification.findFirstOrThrow({
      where: { userId: author.userId, type: 'post.removed' },
    });
    expect(note).toMatchObject({ emailStatus: 'pending' });
    expect(note.body).toContain('Asking for money');

    const open = await mod.client.get('/admin/feed/reports').then(expectStatus(200));
    expect(open.body.data.map((p: { id: string }) => p.id)).not.toContain(bad.body.data.id);
    const resolved = await mod.client
      .get('/admin/feed/reports?status=resolved')
      .then(expectStatus(200));
    expect(resolved.body.data.find((p: { id: string }) => p.id === bad.body.data.id)).toMatchObject(
      { status: 'removed', removedReason: 'Asking for money to get a job is not allowed.' },
    );
    expect(
      await h.prisma.auditLog.count({
        where: { targetId: bad.body.data.id, action: 'post.removed' },
      }),
    ).toBe(1);
  });
});
