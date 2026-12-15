import { randomUUID } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
} from './support/harness';

/** A stand-in for the Gemini REST API that records what it was sent. */
function fakeGemini() {
  const requests: { url: string; key: string | undefined; body: string }[] = [];
  let status = 200;
  const server: Server = createServer((req, res) => {
    let body = '';
    req.on('data', (c: Buffer) => (body += c.toString()));
    req.on('end', () => {
      requests.push({ url: req.url ?? '', key: req.headers['x-goog-api-key'] as string, body });
      res.writeHead(status, { 'content-type': 'application/json' });
      const review = {
        score: 82,
        verdict: 'strong',
        summary: 'Solid cashier background that matches the job.',
        strengths: ['Two and a half years as a cashier', 'Can start within two weeks'],
        gaps: ['No inventory experience mentioned'],
        questions: ['How do you handle a till that does not balance?'],
      };
      res.end(
        status === 200
          ? JSON.stringify({
              candidates: [{ content: { parts: [{ text: JSON.stringify(review) }] } }],
            })
          : JSON.stringify({ error: { code: status } }),
      );
    });
  });
  return {
    requests,
    setStatus: (s: number) => (status = s),
    start: () =>
      new Promise<string>((resolve) =>
        server.listen(0, '127.0.0.1', () =>
          resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/v1beta`),
        ),
      ),
    stop: () => new Promise<void>((resolve) => server.close(() => resolve())),
  };
}

describe('AI applicant evaluation', () => {
  let h: Harness;
  const gemini = fakeGemini();
  let categoryId: string;
  const saved = { ...process.env };

  beforeAll(async () => {
    process.env['GEMINI_API_BASE'] = await gemini.start();
    process.env['GEMINI_API_KEY'] = 'test-key';
    process.env['GEMINI_MODEL'] = 'test-model';
    h = await createHarness();
    const categories = await new Client(h.app)
      .get('/taxonomy/job-categories')
      .then(expectStatus(200));
    categoryId = categories.body.data[0].id;
  });

  afterAll(async () => {
    await h.close();
    await gemini.stop();
    for (const k of ['GEMINI_API_BASE', 'GEMINI_API_KEY', 'GEMINI_MODEL']) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  it('sends only anonymised facts and stores the review', async () => {
    const owner = await signUpAndLogin(h, 'ai-owner');
    const org = await owner.client
      .post('/orgs', { name: `AI ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Head office',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    await h.prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    const job = await owner.client
      .post(`/orgs/${orgId}/jobs`, {
        title: 'Supermarket cashier',
        description: 'Handle the till, count cash at closing and help customers find products.',
        categoryId,
        branchId: branch.body.data.id,
        employmentType: 'full_time',
        workMode: 'on_site',
        requiredSkills: ['Cash handling'],
        screeningQuestions: [
          { prompt: 'Can you start within two weeks?', kind: 'yes_no', mustHave: true },
          { prompt: 'Anything else we should know?', kind: 'text' },
        ],
      })
      .then(expectStatus(201));
    const jobId = job.body.data.id as string;
    const [q1, q2] = job.body.data.screeningQuestions as { id: string }[];
    await owner.client
      .post(`/orgs/${orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const seeker = await signUpAndLogin(h, 'ai-seeker');
    await seeker.client
      .put('/candidates/me', {
        headline: 'Cashier, reach me at seeker@example.com',
        summary: 'I am a private person',
      })
      .then(expectStatus(200));
    await seeker.client
      .put('/candidates/me/skills', { skills: [{ name: 'Cash handling' }] })
      .then(expectStatus(200));
    const applied = await seeker.client
      .post(`/jobs/${jobId}/applications`, {
        coverNote: 'Secret cover note',
        answers: [
          { questionId: q1!.id, answer: true },
          { questionId: q2!.id, answer: 'My uncle works there' },
        ],
      })
      .then(expectStatus(201));
    const appId = applied.body.data.id as string;

    const before = await owner.client
      .get(`/orgs/${orgId}/applications/${appId}`)
      .then(expectStatus(200));
    expect(before.body.data).toMatchObject({ aiReview: null, aiAvailable: true, aiEnabled: false });

    // Off until the employer opts in; nothing is sent to Gemini.
    const off = await owner.client.post(`/orgs/${orgId}/applications/${appId}/ai-review`, {});
    expect(off.status).toBe(403);
    expect(gemini.requests).toHaveLength(0);
    const enabled = await owner.client
      .patch(`/orgs/${orgId}`, { aiReviewEnabled: true })
      .then(expectStatus(200));
    expect(enabled.body.data.aiReviewEnabled).toBe(true);

    const res = await owner.client
      .post(`/orgs/${orgId}/applications/${appId}/ai-review`, {})
      .then(expectStatus(200));
    expect(res.body.data).toMatchObject({
      score: 82,
      verdict: 'strong',
      model: 'test-model',
      strengths: ['Two and a half years as a cashier', 'Can start within two weeks'],
    });

    expect(gemini.requests).toHaveLength(1);
    const sent = gemini.requests[0]!;
    expect(sent.url).toBe('/v1beta/models/test-model:generateContent');
    expect(sent.key).toBe('test-key');
    for (const secret of [
      'Test ai-seeker',
      seeker.email,
      'seeker@example.com',
      'private person',
      'Secret cover note',
      'My uncle',
      'Head office',
    ]) {
      expect(sent.body).not.toContain(secret);
    }
    expect(sent.body).toContain('Supermarket cashier');
    expect(sent.body).toContain('Cash handling');

    const detail = await owner.client
      .get(`/orgs/${orgId}/applications/${appId}`)
      .then(expectStatus(200));
    expect(detail.body.data.aiReview).toMatchObject({ score: 82, verdict: 'strong' });
    const list = await owner.client
      .get(`/orgs/${orgId}/applications?jobId=${jobId}`)
      .then(expectStatus(200));
    expect(list.body.data[0].aiScore).toBe(82);

    // Turning it off hides stored reviews and blocks new ones.
    await owner.client.patch(`/orgs/${orgId}`, { aiReviewEnabled: false }).then(expectStatus(200));
    const hidden = await owner.client
      .get(`/orgs/${orgId}/applications/${appId}`)
      .then(expectStatus(200));
    expect(hidden.body.data).toMatchObject({ aiReview: null, aiEnabled: false });
    const hiddenList = await owner.client
      .get(`/orgs/${orgId}/applications?jobId=${jobId}`)
      .then(expectStatus(200));
    expect(hiddenList.body.data[0].aiScore).toBeNull();
    await owner.client.patch(`/orgs/${orgId}`, { aiReviewEnabled: true }).then(expectStatus(200));

    // Quota errors from Google come back as a clear 429.
    gemini.setStatus(429);
    const limited = await owner.client.post(`/orgs/${orgId}/applications/${appId}/ai-review`, {});
    expect(limited.status).toBe(429);
    gemini.setStatus(200);

    // Other organizations cannot evaluate it, and the candidate never sees it.
    const stranger = await signUpAndLogin(h, 'ai-stranger');
    const otherOrg = await stranger.client
      .post('/orgs', { name: `AI other ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const denied = await stranger.client.post(
      `/orgs/${otherOrg.body.data.id}/applications/${appId}/ai-review`,
      {},
    );
    expect(denied.status).toBe(404);
    const mine = await seeker.client.get(`/me/applications/${appId}`).then(expectStatus(200));
    expect(JSON.stringify(mine.body.data)).not.toContain('Solid cashier');
  });
});
