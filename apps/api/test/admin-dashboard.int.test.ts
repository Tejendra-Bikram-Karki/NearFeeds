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

describe('admin dashboard', () => {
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

  /** An unverified employer whose job waits for approval. */
  async function pendingJob(label: string) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Admin ${label} ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const orgId = org.body.data.id as string;
    const branch = await owner.client
      .post(`/orgs/${orgId}/branches`, {
        name: 'Shop',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    const title = `Business Head ${randomUUID().slice(0, 6)}`;
    const job = await owner.client
      .post(`/orgs/${orgId}/jobs`, {
        title,
        description: 'Lead the business, set targets and grow sales across the valley.',
        categoryId,
        branchId: branch.body.data.id,
        employmentType: 'full_time',
        workMode: 'on_site',
      })
      .then(expectStatus(201));
    const jobId = job.body.data.id as string;
    const published = await owner.client
      .post(`/orgs/${orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(published.body.data.status).toBe('pending_approval');
    return { owner, orgId, jobId, title };
  }

  it('shows each admin only the counts their role can read', async () => {
    await pendingJob('overview');
    const admin = await platformAdmin(h, 'super_admin');
    const all = await admin.client.get('/admin/overview').then(expectStatus(200));
    expect(all.body.data.roles).toEqual(['super_admin']);
    expect(all.body.data.jobs.pending).toBeGreaterThan(0);
    expect(all.body.data.users.total).toBeGreaterThan(0);
    expect(all.body.data.verification).not.toBeNull();

    const moderator = await platformAdmin(h, 'content_moderator');
    const some = await moderator.client.get('/admin/overview').then(expectStatus(200));
    expect(some.body.data.jobs).not.toBeNull();
    expect(some.body.data.verification).toBeNull();

    const nobody = await signUpAndLogin(h, 'overview-nobody');
    await nobody.client.get('/admin/overview').then(expectStatus(403));
  });

  it('lists jobs by status, approves one and takes a live one down', async () => {
    const { owner, orgId, jobId, title } = await pendingJob('review');
    const admin = await platformAdmin(h, 'super_admin');

    // Waiting jobs are not in search.
    const before = await new Client(h.app)
      .post('/discovery/jobs', { origin: PLACES.basantapur, radiusKm: 5, q: title })
      .then(expectStatus(200));
    expect(before.body.data).toHaveLength(0);

    const waiting = await admin.client
      .get(`/admin/jobs?q=${encodeURIComponent(title)}`)
      .then(expectStatus(200));
    expect(waiting.body.data.map((j: { id: string }) => j.id)).toEqual([jobId]);

    await admin.client
      .post(`/admin/jobs/${jobId}/decision`, { decision: 'approved' })
      .then(expectStatus(204));
    const after = await new Client(h.app)
      .post('/discovery/jobs', { origin: PLACES.basantapur, radiusKm: 5, q: title })
      .then(expectStatus(200));
    expect(after.body.data.map((j: { id: string }) => j.id)).toEqual([jobId]);

    const live = await admin.client
      .get(`/admin/jobs?status=published&q=${encodeURIComponent(title)}`)
      .then(expectStatus(200));
    expect(live.body.data[0].id).toBe(jobId);

    await admin.client
      .post(`/admin/jobs/${jobId}/decision`, { decision: 'rejected' })
      .then(expectStatus(400));
    await admin.client
      .post(`/admin/jobs/${jobId}/decision`, { decision: 'rejected', reason: 'Asks for a fee.' })
      .then(expectStatus(204));
    await admin.client
      .post(`/admin/jobs/${jobId}/decision`, { decision: 'approved' })
      .then(expectStatus(409));
    const mine = await owner.client.get(`/orgs/${orgId}/jobs/${jobId}`).then(expectStatus(200));
    expect(mine.body.data).toMatchObject({
      status: 'rejected',
      moderationReason: 'Asks for a fee.',
    });
    await new Client(h.app).get(`/jobs/${jobId}`).then(expectStatus(404));
  });

  it('shows a user with their profile and organizations', async () => {
    const { owner, orgId } = await pendingJob('detail');
    await owner.client.put('/candidates/me', { headline: 'Sales lead' }).then(expectStatus(200));
    const admin = await platformAdmin(h, 'super_admin');
    const detail = await admin.client.get(`/admin/users/${owner.userId}`).then(expectStatus(200));
    expect(detail.body.data.profile).toMatchObject({ headline: 'Sales lead', hasResume: false });
    expect(detail.body.data.organizations.map((o: { id: string }) => o.id)).toEqual([orgId]);
    expect(detail.body.data.applications).toBe(0);
  });
});
