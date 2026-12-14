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

describe('saved jobs', () => {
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

  async function liveJob(label: string) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Saved ${label} ${randomUUID().slice(0, 6)}` })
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
        title: `Waiter ${label}`,
        description: 'Take orders, serve food and keep the dining area clean and welcoming.',
        categoryId,
        branchId: branch.body.data.id,
        employmentType: 'full_time',
        workMode: 'on_site',
      })
      .then(expectStatus(201));
    const jobId = job.body.data.id as string;
    await owner.client
      .post(`/orgs/${orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    return { ...owner, orgId, jobId };
  }

  it('saves, lists, marks closed jobs and removes', async () => {
    const employer = await liveJob('saved-employer');
    const seeker = await signUpAndLogin(h, 'saved-seeker');

    expect((await new Client(h.app).put(`/me/saved-jobs/${employer.jobId}`, {})).status).toBe(401);
    await seeker.client.put(`/me/saved-jobs/${employer.jobId}`, {}).then(expectStatus(204));
    // Saving twice is fine.
    await seeker.client.put(`/me/saved-jobs/${employer.jobId}`, {}).then(expectStatus(204));
    expect((await seeker.client.put(`/me/saved-jobs/${randomUUID()}`, {})).status).toBe(404);

    const ids = await seeker.client.get('/me/saved-jobs/ids').then(expectStatus(200));
    expect(ids.body.data).toEqual([employer.jobId]);
    const list = await seeker.client.get('/me/saved-jobs').then(expectStatus(200));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      open: true,
      applied: false,
      job: { id: employer.jobId, title: 'Waiter saved-employer' },
    });

    // Another member's list is their own.
    const other = await signUpAndLogin(h, 'saved-other');
    expect((await other.client.get('/me/saved-jobs')).body.data).toEqual([]);

    // A closed job stays in the list, marked as no longer open, and can't be saved anew.
    await h.prisma.listing.update({
      where: { id: employer.jobId },
      data: { status: 'closed', closedAt: new Date() },
    });
    const closed = await seeker.client.get('/me/saved-jobs').then(expectStatus(200));
    expect(closed.body.data[0].open).toBe(false);
    expect((await other.client.put(`/me/saved-jobs/${employer.jobId}`, {})).status).toBe(404);

    await seeker.client.delete(`/me/saved-jobs/${employer.jobId}`).then(expectStatus(204));
    expect((await seeker.client.get('/me/saved-jobs/ids')).body.data).toEqual([]);
  });
});
