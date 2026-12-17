import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createHarness,
  expectStatus,
  type Harness,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

describe('Super Admin bulk manager', () => {
  let h: Harness;
  let thamel: string;

  beforeAll(async () => {
    h = await createHarness();
    thamel = (await h.prisma.locality.findFirstOrThrow({ where: { name: 'Thamel' } })).id;
  });

  afterAll(async () => {
    await h.close();
  });

  it('lists, edits, removes, restores and erases feed posts in bulk, Super Admins only', async () => {
    const tag = randomUUID().slice(0, 8);
    const author = await signUpAndLogin(h, 'bulk-author');
    const ids: string[] = [];
    for (const n of [1, 2, 3]) {
      const res = await author.client
        .post('/feed/posts', {
          kind: 'update',
          body: `Bulk ${tag} number ${n}`,
          localityId: thamel,
        })
        .then(expectStatus(201));
      ids.push(res.body.data.id);
    }

    // Other platform roles cannot reach it, even with every moderation permission.
    const other = await platformAdmin(h, 'platform_admin');
    expect((await other.client.get('/admin/manage/post')).status).toBe(403);
    expect(
      (await other.client.post('/admin/manage/post/bulk', { ids, action: 'delete' })).status,
    ).toBe(403);
    // Members neither.
    expect((await author.client.get('/admin/manage/post')).status).toBe(403);

    const admin = await platformAdmin(h, 'super_admin');
    const list = await admin.client
      .get(`/admin/manage/post?q=${tag}&limit=2`)
      .then(expectStatus(200));
    expect(list.body.data).toHaveLength(2);
    expect(list.body.data[0]).toMatchObject({
      id: ids[2],
      status: 'published',
      editable: `Bulk ${tag} number 3`,
    });
    const next = await admin.client
      .get(`/admin/manage/post?q=${tag}&limit=2&cursor=${list.body.meta.nextCursor}`)
      .then(expectStatus(200));
    expect(next.body.data.map((r: { id: string }) => r.id)).toEqual([ids[0]]);
    expect(next.body.meta.nextCursor).toBeNull();

    // A reason is required to remove, and actions must fit the kind of item.
    expect(
      (await admin.client.post('/admin/manage/post/bulk', { ids, action: 'remove' })).status,
    ).toBe(422);
    expect(
      (
        await admin.client.post('/admin/manage/post/bulk', {
          ids,
          action: 'suspend',
          reason: 'Spam posts',
        })
      ).status,
    ).toBe(400);
    expect((await admin.client.get('/admin/manage/nothing')).status).toBe(404);

    await admin.client
      .patch(`/admin/manage/post/${ids[0]}`, { text: `Edited ${tag}` })
      .then(expectStatus(204));
    expect((await h.prisma.post.findUniqueOrThrow({ where: { id: ids[0] } })).body).toBe(
      `Edited ${tag}`,
    );

    const removed = await admin.client
      .post('/admin/manage/post/bulk', {
        ids: ids.slice(0, 2),
        action: 'remove',
        reason: 'Spam posts',
      })
      .then(expectStatus(200));
    expect(removed.body.data.done).toHaveLength(2);
    // Doing it again reports each item rather than failing the whole batch.
    const again = await admin.client
      .post('/admin/manage/post/bulk', { ids, action: 'remove', reason: 'Spam posts' })
      .then(expectStatus(200));
    expect(again.body.data.done).toEqual([ids[2]]);
    expect(again.body.data.failed.map((f: { id: string }) => f.id).sort()).toEqual(
      ids.slice(0, 2).sort(),
    );
    expect(again.body.data.failed[0].message).toBe('Already removed.');

    const notice = await h.prisma.notification.findFirst({
      where: { userId: author.userId, type: 'post.removed' },
    });
    expect(notice?.body).toContain('Spam posts');

    await admin.client
      .post('/admin/manage/post/bulk', { ids: [ids[0]], action: 'restore' })
      .then(expectStatus(200));
    expect((await h.prisma.post.findUniqueOrThrow({ where: { id: ids[0] } })).status).toBe(
      'published',
    );

    const erased = await admin.client
      .post('/admin/manage/post/bulk', { ids: [ids[1], randomUUID()], action: 'delete' })
      .then(expectStatus(200));
    expect(erased.body.data.done).toEqual([ids[1]]);
    expect(erased.body.data.failed).toHaveLength(1);
    expect(await h.prisma.post.count({ where: { id: ids[1] } })).toBe(0);

    const audit = await h.prisma.auditLog.findMany({
      where: {
        actorUserId: admin.userId,
        action: { in: ['admin.bulk_action', 'admin.post_erased'] },
      },
    });
    expect(audit.map((a) => a.action)).toContain('admin.post_erased');
    expect(audit.filter((a) => a.action === 'admin.bulk_action').length).toBeGreaterThanOrEqual(4);
  });

  it('pages jobs, listings, walkers and reels for Super Admins', async () => {
    const admin = await platformAdmin(h, 'super_admin');
    for (const type of ['job', 'listing', 'walker', 'reel']) {
      const res = await admin.client.get(`/admin/manage/${type}?limit=5`).then(expectStatus(200));
      expect(Array.isArray(res.body.data)).toBe(true);
    }
  });
});
