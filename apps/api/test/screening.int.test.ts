import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
} from './support/harness';

const QUESTIONS = [
  { prompt: 'Can you start within two weeks?', kind: 'yes_no', mustHave: true, ideal: 'yes' },
  { prompt: 'Years of experience as a cashier?', kind: 'number', mustHave: true, min: 2 },
  { prompt: 'Which languages do you speak?', kind: 'text' },
];

describe('screening questions', () => {
  let h: Harness;
  let categoryId: string;

  beforeAll(async () => {
    h = await createHarness();
    const categories = await new Client(h.app)
      .get('/taxonomy/job-categories')
      .then(expectStatus(200));
    categoryId = categories.body.data[0].id;
  });

  afterAll(async () => {
    await h.close();
  });

  async function employerWithBranch(label: string) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Screen ${label} ${randomUUID().slice(0, 6)}` })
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
    return { ...owner, orgId, branchId: branch.body.data.id as string };
  }

  function jobBody(branchId: string, screeningQuestions: unknown[]) {
    return {
      title: 'Cashier with questions',
      description: 'Handle the till, count cash at closing and help customers find products.',
      categoryId,
      branchId,
      employmentType: 'full_time',
      workMode: 'on_site',
      screeningQuestions,
    };
  }

  async function seeker(label: string) {
    const s = await signUpAndLogin(h, label);
    await s.client
      .put('/candidates/me', { headline: 'Cashier with 3 years in retail' })
      .then(expectStatus(200));
    return s;
  }

  it('validates questions on the job', async () => {
    const e = await employerWithBranch('screen-validate');
    const bad = [
      [{ prompt: 'Tell us about you', kind: 'text', mustHave: true }],
      [{ prompt: 'Years of experience?', kind: 'number', mustHave: true }],
      Array.from({ length: 6 }, (_, i) => ({ prompt: `Question number ${i}?`, kind: 'yes_no' })),
    ];
    for (const qs of bad) {
      const res = await e.client.post(`/orgs/${e.orgId}/jobs`, jobBody(e.branchId, qs));
      expect(res.status).toBe(422);
    }
  });

  it('hides ideal answers, scores must-haves and shows answers to the employer', async () => {
    const e = await employerWithBranch('screen-employer');
    const created = await e.client
      .post(`/orgs/${e.orgId}/jobs`, jobBody(e.branchId, QUESTIONS))
      .then(expectStatus(201));
    const jobId = created.body.data.id as string;
    const stored = created.body.data.screeningQuestions as { id: string; kind: string }[];
    expect(stored).toHaveLength(3);
    expect(stored[0]).toMatchObject({ kind: 'yes_no', mustHave: true, ideal: 'yes' });
    expect(stored[1]).toMatchObject({ kind: 'number', min: 2 });
    await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    // Editing keeps question ids.
    const edited = await e.client
      .put(`/orgs/${e.orgId}/jobs/${jobId}`, jobBody(e.branchId, stored))
      .then(expectStatus(200));
    expect(edited.body.data.screeningQuestions.map((q: { id: string }) => q.id)).toEqual(
      stored.map((q) => q.id),
    );

    const pub = await new Client(h.app).get(`/jobs/${jobId}`).then(expectStatus(200));
    expect(pub.body.data.screeningQuestions).toEqual(
      stored.map((q) => ({ id: q.id, prompt: expect.any(String), kind: q.kind })),
    );
    expect(JSON.stringify(pub.body.data.screeningQuestions)).not.toContain('ideal');

    const [yes, years, langs] = stored.map((q) => q.id);
    const good = await seeker('screen-good');
    // Every question needs an answer of the right type.
    const missing = await good.client.post(`/jobs/${jobId}/applications`, {
      answers: [{ questionId: yes, answer: true }],
    });
    expect(missing.status).toBe(400);
    const wrongType = await good.client.post(`/jobs/${jobId}/applications`, {
      answers: [
        { questionId: yes, answer: 'yes' },
        { questionId: years, answer: 3 },
        { questionId: langs, answer: 'Nepali' },
      ],
    });
    expect(wrongType.status).toBe(400);

    await good.client
      .post(`/jobs/${jobId}/applications`, {
        answers: [
          { questionId: yes, answer: true },
          { questionId: years, answer: 3 },
          { questionId: langs, answer: 'Nepali, English' },
        ],
      })
      .then(expectStatus(201));
    const weak = await seeker('screen-weak');
    await weak.client
      .post(`/jobs/${jobId}/applications`, {
        answers: [
          { questionId: yes, answer: true },
          { questionId: years, answer: 1 },
          { questionId: langs, answer: 'Nepali' },
        ],
      })
      .then(expectStatus(201));

    const all = await e.client
      .get(`/orgs/${e.orgId}/applications?jobId=${jobId}`)
      .then(expectStatus(200));
    expect(all.body.data).toHaveLength(2);
    const passed = await e.client
      .get(`/orgs/${e.orgId}/applications?jobId=${jobId}&screening=passed`)
      .then(expectStatus(200));
    expect(passed.body.data).toHaveLength(1);
    expect(passed.body.data[0]).toMatchObject({
      screeningPassed: true,
      candidate: { fullName: 'Test screen-good' },
    });

    const weakRow = all.body.data.find((r: { screeningPassed: boolean }) => !r.screeningPassed);
    const detail = await e.client
      .get(`/orgs/${e.orgId}/applications/${weakRow.id}`)
      .then(expectStatus(200));
    expect(detail.body.data.screeningPassed).toBe(false);
    expect(detail.body.data.screeningAnswers).toEqual([
      expect.objectContaining({ id: yes, answer: true, meets: true }),
      expect.objectContaining({ id: years, answer: 1, meets: false, min: 2 }),
      expect.objectContaining({ id: langs, answer: 'Nepali', meets: null }),
    ]);
  });

  it('stores nothing for jobs without questions', async () => {
    const e = await employerWithBranch('screen-none');
    const created = await e.client
      .post(`/orgs/${e.orgId}/jobs`, jobBody(e.branchId, []))
      .then(expectStatus(201));
    const jobId = created.body.data.id as string;
    await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    const s = await seeker('screen-plain');
    await s.client.post(`/jobs/${jobId}/applications`, {}).then(expectStatus(201));
    const list = await e.client
      .get(`/orgs/${e.orgId}/applications?jobId=${jobId}`)
      .then(expectStatus(200));
    expect(list.body.data[0].screeningPassed).toBeNull();

    // Without a Gemini key the AI evaluation says it is not set up.
    const appId = list.body.data[0].id as string;
    const detail = await e.client
      .get(`/orgs/${e.orgId}/applications/${appId}`)
      .then(expectStatus(200));
    expect(detail.body.data.aiAvailable).toBe(false);
    const ai = await e.client.post(`/orgs/${e.orgId}/applications/${appId}/ai-review`, {});
    expect(ai.status).toBe(503);
  });
});
