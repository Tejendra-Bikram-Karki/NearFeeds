import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

/** Smallest valid PNG (1×1 transparent pixel). */
const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64',
);

describe('member profiles', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  it('sets, replaces and clears a profile photo and cover', async () => {
    const asha = await signUpAndLogin(h, 'photo-asha');
    const notImage = await asha.client.post('/documents/upload-url', {
      kind: 'avatar',
      fileName: 'me.pdf',
      contentType: 'application/pdf',
      sizeBytes: 100,
    });
    expect(notImage.status).toBe(422);

    // A document must be uploaded and finished before it can be used.
    const pending = await asha.client
      .post('/documents/upload-url', {
        kind: 'avatar',
        fileName: 'me.png',
        contentType: 'image/png',
        sizeBytes: PNG.length,
      })
      .then(expectStatus(201));
    expect(
      (
        await asha.client.put('/me/photo', {
          kind: 'avatar',
          documentId: pending.body.data.document.id,
        })
      ).status,
    ).toBe(400);

    const first = await uploadDocument(
      asha.client,
      { kind: 'avatar', fileName: 'me.png', contentType: 'image/png' },
      PNG,
    );
    await asha.client
      .put('/me/photo', { kind: 'avatar', documentId: first.id })
      .then(expectStatus(200));
    const cover = await uploadDocument(
      asha.client,
      { kind: 'cover', fileName: 'banner.png', contentType: 'image/png' },
      PNG,
    );
    // A cover upload cannot be used as the profile photo.
    expect(
      (await asha.client.put('/me/photo', { kind: 'avatar', documentId: cover.id })).status,
    ).toBe(400);
    await asha.client
      .put('/me/photo', { kind: 'cover', documentId: cover.id })
      .then(expectStatus(200));

    const viewer = await signUpAndLogin(h, 'photo-viewer');
    const media = await viewer.client.get(`/media/${first.id}`);
    expect(media.status).toBe(302);
    const image = await fetch(media.headers.location as string);
    expect(image.ok).toBe(true);
    expect(image.headers.get('content-type')).toBe('image/png');

    // Someone else cannot use Asha's upload.
    expect(
      (await viewer.client.put('/me/photo', { kind: 'avatar', documentId: first.id })).status,
    ).toBe(400);

    const second = await uploadDocument(
      asha.client,
      { kind: 'avatar', fileName: 'me2.png', contentType: 'image/png' },
      PNG,
    );
    await asha.client
      .put('/me/photo', { kind: 'avatar', documentId: second.id })
      .then(expectStatus(200));
    // The replaced photo is gone.
    expect((await viewer.client.get(`/media/${first.id}`)).status).toBe(404);
    const profile = await viewer.client.get(`/people/${asha.userId}`).then(expectStatus(200));
    expect(profile.body.data).toMatchObject({ avatarId: second.id, coverId: cover.id });

    await asha.client.put('/me/photo', { kind: 'cover', documentId: null }).then(expectStatus(200));
    expect((await viewer.client.get(`/media/${cover.id}`)).status).toBe(404);
  });

  it('shows work history to others only when the profile is public', async () => {
    const ram = await signUpAndLogin(h, 'people-ram');
    await ram.client.put('/candidates/me', { headline: 'Line cook' }).then(expectStatus(200));
    await ram.client
      .put('/candidates/me/location', { location: PLACES.basantapur })
      .then(expectStatus(200));
    await ram.client
      .post('/candidates/me/experiences', {
        title: 'Cook',
        companyName: 'Thamel Kitchen',
        employmentType: 'full_time',
        startDate: '2022-01-01',
      })
      .then(expectStatus(201));
    await ram.client
      .post('/feed/posts', {
        kind: 'update',
        body: 'Learning to make momo at scale.',
        localityId: (await h.prisma.locality.findFirstOrThrow({ where: { name: 'Thamel' } })).id,
      })
      .then(expectStatus(201));

    const mine = await ram.client.get(`/people/${ram.userId}`).then(expectStatus(200));
    expect(mine.body.data).toMatchObject({
      isMe: true,
      canMessage: false,
      visibility: 'private',
      workVisible: true,
      headline: 'Line cook',
      postCount: 1,
    });
    expect(mine.body.data.experiences).toHaveLength(1);

    const sita = await signUpAndLogin(h, 'people-sita');
    const hidden = await sita.client.get(`/people/${ram.userId}`).then(expectStatus(200));
    expect(hidden.body.data).toMatchObject({
      isMe: false,
      canMessage: true,
      workVisible: false,
      headline: 'Line cook',
      experiences: [],
    });
    expect(hidden.body.data).not.toHaveProperty('visibility');
    expect(JSON.stringify(hidden.body)).not.toContain(ram.email);

    await ram.client
      .put('/candidates/me/visibility', { visibility: 'public' })
      .then(expectStatus(200));
    const shown = await sita.client.get(`/people/${ram.userId}`).then(expectStatus(200));
    expect(shown.body.data.workVisible).toBe(true);
    expect(shown.body.data.experiences[0]).toMatchObject({ companyName: 'Thamel Kitchen' });

    await ram.client
      .put('/candidates/me/visibility', { visibility: 'public', isPaused: true })
      .then(expectStatus(200));
    const paused = await sita.client.get(`/people/${ram.userId}`).then(expectStatus(200));
    expect(paused.body.data.workVisible).toBe(false);

    await ram.client.post('/me/blocks', { userId: sita.userId }).then(expectStatus(204));
    const blocked = await sita.client.get(`/people/${ram.userId}`).then(expectStatus(200));
    expect(blocked.body.data.canMessage).toBe(false);

    expect((await sita.client.get('/people/00000000-0000-4000-8000-000000000000')).status).toBe(
      404,
    );
  });
});
