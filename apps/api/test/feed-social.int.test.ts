import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('feed photos, reposts, mentions and people suggestions', () => {
  let h: Harness;
  let thamel: string;

  beforeAll(async () => {
    h = await createHarness();
    thamel = (await h.prisma.locality.findFirstOrThrow({ where: { name: 'Thamel' } })).id;
  });

  afterAll(async () => {
    await h.close();
  });

  const notifications = async (client: Client) =>
    (await client.get('/me/notifications')).body.data as { type: string; title: string }[];

  it('posts photos, shows them while the post is up, and cleans up on delete', async () => {
    const asha = await signUpAndLogin(h, 'photo-post');
    const photo = () =>
      uploadDocument(
        asha.client,
        { kind: 'post_image', fileName: 'shop.png', contentType: 'image/png' },
        PNG,
      );
    const [a, b] = [await photo(), await photo()];

    // A photo-only post is fine; an empty post is not.
    expect(
      (await asha.client.post('/feed/posts', { kind: 'update', localityId: thamel })).status,
    ).toBe(422);
    const post = await asha.client
      .post('/feed/posts', { kind: 'update', localityId: thamel, imageIds: [a.id, b.id] })
      .then(expectStatus(201));
    expect(post.body.data.images).toEqual([a.id, b.id]);

    // A photo can be used once, and only by its owner.
    expect(
      (
        await asha.client.post('/feed/posts', {
          kind: 'update',
          body: 'again',
          localityId: thamel,
          imageIds: [a.id],
        })
      ).status,
    ).toBe(400);
    const other = await signUpAndLogin(h, 'photo-thief');
    expect(
      (
        await other.client.post('/feed/posts', {
          kind: 'update',
          body: 'mine now',
          localityId: thamel,
          imageIds: [randomUUID()],
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await asha.client.post('/feed/posts', {
          kind: 'update',
          body: 'too many',
          localityId: thamel,
          imageIds: [randomUUID(), randomUUID(), randomUUID(), randomUUID(), randomUUID()],
        })
      ).status,
    ).toBe(422);

    expect((await other.client.get(`/media/${a.id}`)).status).toBe(302);
    await asha.client.delete(`/feed/posts/${post.body.data.id}`).then(expectStatus(204));
    expect((await other.client.get(`/media/${a.id}`)).status).toBe(404);
    expect((await h.prisma.document.findUniqueOrThrow({ where: { id: b.id } })).status).toBe(
      'deleted',
    );
  });

  it('reposts with thoughts, counts shares and tells the original author', async () => {
    const tag = randomUUID().slice(0, 6);
    const owner = await signUpAndLogin(h, 'repost-owner');
    const fan = await signUpAndLogin(h, 'repost-fan');
    const original = await owner.client
      .post('/feed/posts', { kind: 'hiring', body: `Cook needed ${tag}`, localityId: thamel })
      .then(expectStatus(201));
    const id = original.body.data.id as string;

    const share = await fan.client
      .post('/feed/posts', {
        kind: 'update',
        body: 'Great place to work!',
        localityId: thamel,
        repostOfId: id,
      })
      .then(expectStatus(201));
    expect(share.body.data.repostOf).toMatchObject({
      id,
      body: `Cook needed ${tag}`,
      author: { id: owner.userId },
    });
    // Sharing a plain share shares the original.
    const plain = await fan.client
      .post('/feed/posts', { kind: 'update', localityId: thamel, repostOfId: id })
      .then(expectStatus(201));
    const third = await signUpAndLogin(h, 'repost-third');
    const reshare = await third.client
      .post('/feed/posts', {
        kind: 'update',
        localityId: thamel,
        repostOfId: plain.body.data.id,
      })
      .then(expectStatus(201));
    expect(reshare.body.data.repostOf.id).toBe(id);

    const after = await owner.client.get(`/feed/posts/${id}`).then(expectStatus(200));
    expect(after.body.data.repostCount).toBe(3);
    const told = await notifications(owner.client);
    expect(told.filter((n) => n.type === 'post.repost')).toHaveLength(3);

    await third.client.delete(`/feed/posts/${reshare.body.data.id}`).then(expectStatus(204));
    expect((await owner.client.get(`/feed/posts/${id}`)).body.data.repostCount).toBe(2);

    // When the original goes, shares say so.
    await owner.client.delete(`/feed/posts/${id}`).then(expectStatus(204));
    const orphan = await fan.client
      .get(`/feed/posts/${share.body.data.id}`)
      .then(expectStatus(200));
    expect(orphan.body.data.repostOf).toBeNull();
    expect(
      (await fan.client.post('/feed/posts', { kind: 'update', localityId: thamel, repostOfId: id }))
        .status,
    ).toBe(404);
  });

  it('suggests people by name and notifies those mentioned, except blocked people', async () => {
    const tag = randomUUID().slice(0, 6);
    const writer = await signUpAndLogin(h, `mention-writer`);
    const sita = await signUpAndLogin(h, `sita-${tag}`);
    const blocker = await signUpAndLogin(h, `blocker-${tag}`);
    await blocker.client.post('/me/blocks', { userId: writer.userId }).then(expectStatus(204));

    const found = await writer.client
      .get(`/people/suggest?q=${encodeURIComponent(`sita-${tag}`)}`)
      .then(expectStatus(200));
    expect(found.body.data).toEqual([
      expect.objectContaining({ id: sita.userId, name: `Test sita-${tag}` }),
    ]);
    // Blocked people and I never appear; special characters are plain text.
    expect((await writer.client.get(`/people/suggest?q=blocker-${tag}`)).body.data).toHaveLength(0);
    expect((await writer.client.get('/people/suggest?q=mention-writer')).body.data).toEqual(
      expect.not.arrayContaining([expect.objectContaining({ id: writer.userId })]),
    );
    await writer.client.get('/people/suggest?q=%25%25').then(expectStatus(200));

    const body = `Ask @[Sita](${sita.userId}) and @[Blocker](${blocker.userId}) about it ${tag}`;
    const post = await writer.client
      .post('/feed/posts', { kind: 'question', body, localityId: thamel })
      .then(expectStatus(201));
    expect(post.body.data.body).toBe(body);
    const sitaHeard = await notifications(sita.client);
    expect(sitaHeard[0]).toMatchObject({
      type: 'post.mention',
      title: 'Test mention-writer mentioned you in a post',
    });
    expect((await notifications(blocker.client)).some((n) => n.type === 'post.mention')).toBe(
      false,
    );

    await writer.client
      .post(`/feed/posts/${post.body.data.id}/comments`, {
        body: `@[Sita](${sita.userId}) what do you think?`,
      })
      .then(expectStatus(201));
    expect((await notifications(sita.client))[0]?.title).toBe(
      'Test mention-writer mentioned you in a comment',
    );

    // With no text, the people I've messaged come first.
    await writer.client
      .post('/me/conversations', { userId: sita.userId, body: 'Hi!' })
      .then(expectStatus(201));
    const recent = await writer.client.get('/people/suggest').then(expectStatus(200));
    expect(recent.body.data[0].id).toBe(sita.userId);
  });
});
