import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  platformAdmin,
  signUpAndLogin,
} from './support/harness';

/** Thamel, about 1.6 km from Basantapur; Bhaktapur is about 12 km away. */
const THAMEL = { lat: 27.7153, lng: 85.3123 };
const BHAKTAPUR = { lat: 27.671, lng: 85.4298 };

describe('jobs, moderation and discovery', () => {
  let h: Harness;
  let categoryId: string;
  let otherCategoryId: string;

  beforeAll(async () => {
    h = await createHarness();
    const categories = await new Client(h.app)
      .get('/taxonomy/job-categories')
      .then(expectStatus(200));
    expect(categories.body.data.length).toBeGreaterThan(10);
    categoryId = categories.body.data.find(
      (c: { slug: string }) => c.slug === 'accounting-finance',
    ).id;
    otherCategoryId = categories.body.data.find((c: { slug: string }) => c.slug === 'security').id;
  });

  afterAll(async () => {
    await h.close();
  });

  /** An organization with a head office at Basantapur, Kathmandu. */
  async function employer(label: string, verified = false) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Jobs ${label} ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const branch = await owner.client
      .post(`/orgs/${org.body.data.id}/branches`, {
        name: 'Head office',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    if (verified) {
      await h.prisma.organization.update({
        where: { id: org.body.data.id },
        data: { verification: 'verified', verifiedAt: new Date() },
      });
    }
    return { ...owner, orgId: org.body.data.id as string, branchId: branch.body.data.id as string };
  }

  const jobBody = (tag: string, branchId: string, extra: object = {}) => ({
    title: `Accountant ${tag}`,
    description:
      'Keep the books for our shops, file monthly VAT returns and pay suppliers on time.',
    categoryId,
    branchId,
    employmentType: 'full_time',
    workMode: 'on_site',
    salaryMin: 35000,
    salaryMax: 50000,
    minExperienceYears: 2,
    educationLevel: 'plus_two',
    requiredSkills: ['Tally', 'Bookkeeping'],
    preferredSkills: ['Excel'],
    benefits: ['Lunch'],
    ...extra,
  });

  const search = (client: Client, body: object) =>
    client.post('/discovery/jobs', { radiusKm: 5, ...body }).then(expectStatus(200));

  it('sends unverified employers’ jobs to moderation, then lists them once approved', async () => {
    const e = await employer('jobs-unverified');
    const tag = randomUUID().slice(0, 8);

    const noBranch = await e.client.post(`/orgs/${e.orgId}/jobs`, {
      ...jobBody(tag, e.branchId),
      branchId: '',
    });
    expect(noBranch.status).toBe(422);

    const draft = await e.client
      .post(`/orgs/${e.orgId}/jobs`, jobBody(tag, e.branchId))
      .then(expectStatus(201));
    const jobId = draft.body.data.id;
    expect(draft.body.data.status).toBe('draft');
    expect(draft.body.data.requiredSkills.map((s: { name: string }) => s.name)).toEqual([
      'Bookkeeping',
      'Tally',
    ]);

    const submitted = await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(submitted.body.data.status).toBe('pending_approval');

    const anon = new Client(h.app);
    expect((await anon.get(`/jobs/${jobId}`)).status).toBe(404);
    expect((await search(anon, { origin: THAMEL, q: tag })).body.data).toHaveLength(0);

    const moderator = await platformAdmin(h, 'content_moderator');
    const queue = await moderator.client.get('/admin/jobs').then(expectStatus(200));
    expect(queue.body.data.some((j: { id: string }) => j.id === jobId)).toBe(true);
    expect(
      (await moderator.client.post(`/admin/jobs/${jobId}/decision`, { decision: 'rejected' }))
        .status,
    ).toBe(400);
    await moderator.client
      .post(`/admin/jobs/${jobId}/decision`, { decision: 'approved' })
      .then(expectStatus(204));

    const live = await anon.get(`/jobs/${jobId}`).then(expectStatus(200));
    expect(live.body.data.organization.name).toMatch(/^Jobs jobs-unverified/);
    expect(live.body.data.workplace.lat).toBeCloseTo(PLACES.basantapur.lat, 3);
    expect(live.body.data.moderationReason).toBeUndefined();

    // Within 5 km of Thamel, not within 5 km of Bhaktapur.
    const near = await search(anon, { origin: THAMEL, q: tag });
    expect(near.body.data).toHaveLength(1);
    expect(near.body.data[0].distanceKm).toBeGreaterThan(1);
    expect(near.body.data[0].distanceKm).toBeLessThan(2.5);
    expect(near.body.data[0].match).toBeNull();
    const far = await search(anon, { origin: BHAKTAPUR, q: tag });
    expect(far.body.data).toHaveLength(0);
    expect(far.body.meta.expansion).toEqual([
      { radiusKm: 10, count: 0 },
      { radiusKm: 15, count: 1 },
    ]);

    // Changing the text of a live job sends it back to review for unverified employers.
    const edited = await e.client
      .put(`/orgs/${e.orgId}/jobs/${jobId}`, {
        ...jobBody(tag, e.branchId),
        title: `Senior accountant ${tag}`,
      })
      .then(expectStatus(200));
    expect(edited.body.data.status).toBe('pending_approval');
  });

  it('publishes verified employers’ jobs at once and runs the lifecycle', async () => {
    const e = await employer('jobs-verified', true);
    const tag = randomUUID().slice(0, 8);
    const job = await e.client
      .post(`/orgs/${e.orgId}/jobs`, jobBody(tag, e.branchId, { lifetimeDays: 14 }))
      .then(expectStatus(201));
    const jobId = job.body.data.id;
    const act = (action: string) =>
      e.client.post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action });

    const published = await act('publish').then(expectStatus(200));
    expect(published.body.data.status).toBe('published');
    const days =
      (new Date(published.body.data.expiresAt).getTime() -
        new Date(published.body.data.publishedAt).getTime()) /
      86_400_000;
    expect(days).toBe(14);

    expect((await act('resume')).status).toBe(409);
    await act('pause').then(expectStatus(200));
    expect((await new Client(h.app).get(`/jobs/${jobId}`)).status).toBe(404);
    await act('resume').then(expectStatus(200));

    // Past its expiry date the job reads as expired and can be published again.
    await h.prisma.listing.update({
      where: { id: jobId },
      data: { expiresAt: new Date(Date.now() - 1000) },
    });
    const expired = await e.client.get(`/orgs/${e.orgId}/jobs/${jobId}`).then(expectStatus(200));
    expect(expired.body.data.displayStatus).toBe('expired');
    expect((await search(new Client(h.app), { origin: THAMEL, q: tag })).body.data).toHaveLength(0);
    await act('publish').then(expectStatus(200));

    const sitemap = await new Client(h.app).get('/sitemap').then(expectStatus(200));
    expect(sitemap.body.data.jobs.map((j: { id: string }) => j.id)).toContain(jobId);
    const slug = (await h.prisma.organization.findUniqueOrThrow({ where: { id: e.orgId } })).slug;
    expect(sitemap.body.data.organizations.map((o: { slug: string }) => o.slug)).toContain(slug);

    await act('close').then(expectStatus(200));
    const after = await new Client(h.app).get('/sitemap').then(expectStatus(200));
    expect(after.body.data.jobs.map((j: { id: string }) => j.id)).not.toContain(jobId);
    expect(
      (await e.client.put(`/orgs/${e.orgId}/jobs/${jobId}`, jobBody(tag, e.branchId))).status,
    ).toBe(409);
  });

  it('keeps jobs to members with the right permission', async () => {
    const e = await employer('jobs-perm', true);
    const stranger = await signUpAndLogin(h, 'jobs-stranger');
    expect((await stranger.client.get(`/orgs/${e.orgId}/jobs`)).status).toBe(404);

    const viewer = await signUpAndLogin(h, 'jobs-viewer');
    const role = await h.prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: 'viewer', organizationId: null },
    });
    const member = await h.prisma.organizationMember.create({
      data: { organizationId: e.orgId, userId: viewer.userId },
    });
    await h.prisma.memberRole.create({
      data: { memberId: member.id, organizationId: e.orgId, roleId: role.id },
    });
    await viewer.client.get(`/orgs/${e.orgId}/jobs`).then(expectStatus(200));
    expect(
      (await viewer.client.post(`/orgs/${e.orgId}/jobs`, jobBody('x', e.branchId))).status,
    ).toBe(403);
    expect(
      (await viewer.client.post(`/orgs/${e.orgId}/discovery/candidates`, { branchId: e.branchId }))
        .status,
    ).toBe(403);
  });

  it('scores and orders jobs for a candidate, hides blocked employers, and lists remote jobs apart', async () => {
    const tag = randomUUID().slice(0, 8);
    const near = await employer('jobs-near', true);
    const strong = await near.client
      .post(`/orgs/${near.orgId}/jobs`, jobBody(tag, near.branchId))
      .then(expectStatus(201));
    await near.client
      .post(`/orgs/${near.orgId}/jobs/${strong.body.data.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    const weak = await near.client
      .post(
        `/orgs/${near.orgId}/jobs`,
        jobBody(tag, near.branchId, {
          title: `Guard ${tag}`,
          categoryId: otherCategoryId,
          requiredSkills: ['Security patrol'],
          preferredSkills: [],
          minExperienceYears: 20,
          educationLevel: 'master',
        }),
      )
      .then(expectStatus(201));
    await near.client
      .post(`/orgs/${near.orgId}/jobs/${weak.body.data.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    const remote = await near.client
      .post(
        `/orgs/${near.orgId}/jobs`,
        jobBody(tag, '', { title: `Remote bookkeeper ${tag}`, workMode: 'remote', branchId: '' }),
      )
      .then(expectStatus(201));
    await near.client
      .post(`/orgs/${near.orgId}/jobs/${remote.body.data.id}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const seeker = await signUpAndLogin(h, 'jobs-seeker');
    await seeker.client.put('/candidates/me', {
      expectedSalaryMin: 40000,
      availability: 'immediately',
    });
    await seeker.client.put('/candidates/me/location', {
      location: { ...PLACES.basantapur, source: 'manual' },
    });
    await seeker.client.put('/candidates/me/skills', {
      skills: [{ name: 'Tally' }, { name: 'Bookkeeping' }, { name: 'Excel' }],
    });
    await seeker.client
      .put('/candidates/me/categories', { categoryIds: [categoryId] })
      .then(expectStatus(200));
    await seeker.client
      .post('/candidates/me/experiences', {
        title: 'Accountant',
        companyName: 'Shop',
        startDate: '2019-01-01',
      })
      .then(expectStatus(201));
    await seeker.client
      .post('/candidates/me/educations', { level: 'bachelor', institution: 'TU' })
      .then(expectStatus(201));

    const res = await search(seeker.client, { origin: 'profile', q: tag, sort: 'best' });
    expect(res.body.data.map((j: { title: string }) => j.title)).toEqual([
      `Accountant ${tag}`,
      `Guard ${tag}`,
    ]);
    expect(res.body.data[0].match.score).toBeGreaterThanOrEqual(90);
    expect(res.body.data[0].match.reasons).toContain('Has 2 of 2 required skills');
    expect(res.body.data[1].match.score).toBeLessThan(50);
    expect(res.body.meta.remote.map((j: { title: string }) => j.title)).toEqual([
      `Remote bookkeeper ${tag}`,
    ]);
    expect(res.body.meta.remote[0].match.score).toBeGreaterThan(80);

    const match = await seeker.client
      .get(`/jobs/${strong.body.data.id}/match`)
      .then(expectStatus(200));
    expect(match.body.data.score).toBe(res.body.data[0].match.score);

    await seeker.client
      .post('/candidates/me/blocked-organizations', { organizationId: near.orgId })
      .then(expectStatus(200));
    const blocked = await search(seeker.client, { origin: 'profile', q: tag });
    expect(blocked.body.data).toHaveLength(0);
    expect(blocked.body.meta.remote).toHaveLength(0);
  });

  it('lets employers find discoverable candidates near a branch, with rounded distances only', async () => {
    const skill = `Skill-${randomUUID().slice(0, 8)}`;
    const e = await employer('cand-search', true);
    const job = await e.client
      .post(
        `/orgs/${e.orgId}/jobs`,
        jobBody('cs', e.branchId, { requiredSkills: [skill], preferredSkills: [] }),
      )
      .then(expectStatus(201));

    async function candidate(label: string, place: object, visibility: string) {
      const c = await signUpAndLogin(h, label);
      await c.client.put('/candidates/me', { headline: `${label} headline` });
      await c.client.put('/candidates/me/location', { location: place });
      await c.client.put('/candidates/me/skills', { skills: [{ name: skill }] });
      await c.client.put('/candidates/me/visibility', { visibility }).then(expectStatus(200));
      return c;
    }
    const visible = await candidate(
      'cs-visible',
      { ...PLACES.basantapur, lat: 27.712, lng: 85.31 },
      'employer_discoverable',
    );
    await candidate('cs-private', PLACES.basantapur, 'private');
    await candidate('cs-far', { ...PLACES.balkot }, 'employer_discoverable');

    const res = await e.client
      .post(`/orgs/${e.orgId}/discovery/candidates`, {
        branchId: e.branchId,
        radiusKm: 5,
        skills: [skill],
        jobId: job.body.data.id,
      })
      .then(expectStatus(200));
    expect(res.body.data.map((c: { headline: string }) => c.headline)).toEqual([
      'cs-visible headline',
    ]);
    expect(Number.isInteger(res.body.data[0].distanceKm)).toBe(true);
    expect(res.body.data[0].match.score).toBeGreaterThan(0);
    expect(JSON.stringify(res.body)).not.toMatch(/"lat"|"lng"|@example\.com/);

    const profileId = res.body.data[0].id;
    const view = await e.client
      .get(`/orgs/${e.orgId}/candidates/${profileId}`)
      .then(expectStatus(200));
    expect(view.body.data.fullName).toBe('Test cs-visible');
    expect(JSON.stringify(view.body)).not.toMatch(/@example\.com|"phone"|"email"/);
    const logged = await h.prisma.auditLog.count({
      where: { action: 'org.candidate_viewed', targetId: profileId, organizationId: e.orgId },
    });
    expect(logged).toBe(1);

    await visible.client
      .post('/candidates/me/blocked-organizations', { organizationId: e.orgId })
      .then(expectStatus(200));
    expect((await e.client.get(`/orgs/${e.orgId}/candidates/${profileId}`)).status).toBe(404);
  });

  it('searches places and returns map pins inside the view', async () => {
    const anon = new Client(h.app);
    const places = await anon.get('/locations/search?q=pokh').then(expectStatus(200));
    expect(places.body.data[0]).toMatchObject({ name: 'Pokhara', district: 'Kaski' });

    const pins = await anon
      .get('/discovery/jobs/map?west=85.29&south=27.69&east=85.33&north=27.72')
      .then(expectStatus(200));
    expect(pins.body.data.length).toBeGreaterThan(0);
    expect(pins.body.data[0]).toHaveProperty('lat');
    const none = await anon
      .get('/discovery/jobs/map?west=80.1&south=28.9&east=80.2&north=29.0')
      .then(expectStatus(200));
    expect(none.body.data).toHaveLength(0);
  });
});
