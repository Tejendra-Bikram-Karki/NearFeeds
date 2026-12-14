import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  signUpAndLogin,
} from './support/harness';

describe('direct messages', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  it('starts a conversation as a request, moves it to the inbox on reply, and tracks unread', async () => {
    const sita = await signUpAndLogin(h, 'dm-sita');
    const ram = await signUpAndLogin(h, 'dm-ram');

    const before = await sita.client
      .get(`/me/conversations/with/${ram.userId}`)
      .then(expectStatus(200));
    expect(before.body.data).toMatchObject({ conversationId: null, canMessage: true });

    const started = await sita.client
      .post('/me/conversations', {
        userId: ram.userId,
        body: 'Hi Ram, are you still looking for work?',
      })
      .then(expectStatus(201));
    const id = started.body.data.conversationId as string;
    // Starting again reuses the same conversation.
    const again = await sita.client
      .post('/me/conversations', { userId: ram.userId, body: 'We have a cashier opening.' })
      .then(expectStatus(201));
    expect(again.body.data.conversationId).toBe(id);

    // Sita sees it in her inbox; for Ram it is a request with two unread messages.
    expect(
      (await sita.client.get('/me/conversations')).body.data.map((c: { id: string }) => c.id),
    ).toContain(id);
    expect((await ram.client.get('/me/conversations')).body.data).toHaveLength(0);
    const requests = await ram.client.get('/me/conversations?box=requests').then(expectStatus(200));
    expect(requests.body.data[0]).toMatchObject({
      id,
      unread: 2,
      person: { name: 'Test dm-sita' },
      lastMessage: { body: 'We have a cashier opening.', mine: false },
    });
    expect((await ram.client.get('/me/conversations/unread-count')).body.data.count).toBe(1);
    // Only the first message notifies.
    expect(
      await h.prisma.notification.count({ where: { userId: ram.userId, type: 'message.request' } }),
    ).toBe(1);

    // Reading marks it read; replying moves it to Ram's inbox.
    const thread = await ram.client.get(`/me/conversations/${id}/messages`).then(expectStatus(200));
    expect(thread.body.data.map((m: { mine: boolean }) => m.mine)).toEqual([false, false]);
    expect(thread.body.meta).toMatchObject({ isRequest: true, canSend: true });
    expect((await ram.client.get('/me/conversations/unread-count')).body.data.count).toBe(0);
    const reply = await ram.client
      .post(`/me/conversations/${id}/messages`, { body: 'Yes! When can I come in?' })
      .then(expectStatus(201));
    expect((await ram.client.get('/me/conversations')).body.data[0].id).toBe(id);

    // Sita polls for new messages after the last one she has.
    const lastSita = thread.body.data[1].id;
    const fresh = await sita.client
      .get(`/me/conversations/${id}/messages?after=${lastSita}`)
      .then(expectStatus(200));
    expect(fresh.body.data).toEqual([
      expect.objectContaining({ id: reply.body.data.id, mine: false }),
    ]);

    // Outsiders cannot read it.
    const eve = await signUpAndLogin(h, 'dm-eve');
    expect((await eve.client.get(`/me/conversations/${id}/messages`)).status).toBe(404);
    expect((await eve.client.post(`/me/conversations/${id}/messages`, { body: 'hi' })).status).toBe(
      404,
    );
    expect((await new Client(h.app).get('/me/conversations')).status).toBe(401);
  });

  it('blocks stop messages both ways and hide the conversation for the blocker', async () => {
    const a = await signUpAndLogin(h, 'dm-block-a');
    const b = await signUpAndLogin(h, 'dm-block-b');
    const started = await b.client
      .post('/me/conversations', { userId: a.userId, body: 'Buy followers cheap!!!' })
      .then(expectStatus(201));
    const id = started.body.data.conversationId;

    await a.client.post('/me/blocks', { userId: b.userId }).then(expectStatus(204));
    expect((await a.client.get('/me/conversations?box=requests')).body.data).toHaveLength(0);
    expect((await a.client.get('/me/conversations/unread-count')).body.data.count).toBe(0);
    expect(
      (await b.client.post(`/me/conversations/${id}/messages`, { body: 'hello?' })).status,
    ).toBe(403);
    expect(
      (await b.client.post('/me/conversations', { userId: a.userId, body: 'hi' })).status,
    ).toBe(403);
    const view = await a.client.get(`/me/conversations/${id}/messages`).then(expectStatus(200));
    expect(view.body.meta).toMatchObject({ blockedByMe: true, canSend: false });

    await a.client.delete(`/me/blocks/${b.userId}`).then(expectStatus(204));
    await b.client
      .post(`/me/conversations/${id}/messages`, { body: 'Sorry.' })
      .then(expectStatus(201));

    // Messaging yourself or an unknown person is refused.
    expect(
      (await a.client.post('/me/conversations', { userId: a.userId, body: 'me' })).status,
    ).toBe(400);
    expect(
      (
        await a.client.post('/me/conversations', {
          userId: '00000000-0000-4000-8000-000000000000',
          body: 'x',
        })
      ).status,
    ).toBe(404);
  });
});
