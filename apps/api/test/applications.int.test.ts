import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

describe('applying to jobs', () => {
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

  /** A verified employer with one live job at Basantapur. */
  async function liveJob(label: string) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Apply ${label} ${randomUUID().slice(0, 6)}` })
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
        title: `Cashier ${label}`,
        description: 'Handle the till, count cash at closing and help customers at the counter.',
        categoryId,
        branchId: branch.body.data.id,
        employmentType: 'full_time',
        workMode: 'on_site',
        requiredSkills: ['Cash handling'],
      })
      .then(expectStatus(201));
    const jobId = job.body.data.id as string;
    await owner.client
      .post(`/orgs/${orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    return { ...owner, orgId, jobId };
  }

  async function candidate(label: string) {
    const c = await signUpAndLogin(h, label);
    await c.client
      .put('/candidates/me', { headline: 'Cashier with 3 years in retail', hideContact: true })
      .then(expectStatus(200));
    await c.client
      .put('/candidates/me/skills', { skills: [{ name: 'Cash handling' }] })
      .then(expectStatus(200));
    return c;
  }

  it('sends an application once, freezes what was sent and lists it', async () => {
    const employer = await liveJob('apply-once');
    const seeker = await candidate('apply-seeker');
    const resume = await uploadDocument(seeker.client, {
      kind: 'resume',
      fileName: 'cv.pdf',
      contentType: 'application/pdf',
    });
    await seeker.client
      .put('/candidates/me/resume', { documentId: resume.id })
      .then(expectStatus(200));

    const mine0 = await seeker.client
      .get(`/jobs/${employer.jobId}/applications/mine`)
      .then(expectStatus(200));
    expect(mine0.body.data).toBeNull();

    const sent = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, { coverNote: '  I live nearby.  ' })
      .then(expectStatus(201));
    const app = sent.body.data;
    expect(app).toMatchObject({
      status: 'submitted',
      coverNote: 'I live nearby.',
      resumeFileName: 'cv.pdf',
      canWithdraw: true,
      job: { id: employer.jobId, title: 'Cashier apply-once', displayStatus: 'published' },
    });
    expect(app.matchScore).toBeGreaterThan(0);

    // Applying again returns the same application.
    const again = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(200));
    expect(again.body.data.id).toBe(app.id);

    // The snapshot carries contact details (shared by applying) and is not changed by edits.
    await seeker.client
      .put('/candidates/me', { headline: 'Changed headline' })
      .then(expectStatus(200));
    const row = await h.prisma.application.findUniqueOrThrow({ where: { id: app.id } });
    const snapshot = row.profileSnapshot as { headline: string; contact: { email: string } };
    expect(snapshot.headline).toBe('Cashier with 3 years in retail');
    expect(snapshot.contact.email).toBe(seeker.email);
    expect(row.organizationId).toBe(employer.orgId);

    // The sent resume cannot be deleted while the application stands.
    await seeker.client.delete(`/documents/${resume.id}`).then(expectStatus(403));

    const list = await seeker.client.get('/me/applications').then(expectStatus(200));
    expect(list.body.data.map((a: { id: string }) => a.id)).toEqual([app.id]);
    const detail = await seeker.client.get(`/me/applications/${app.id}`).then(expectStatus(200));
    expect(detail.body.data.events.map((e: { type: string }) => e.type)).toEqual(['submitted']);

    // Nobody else can read it.
    const other = await signUpAndLogin(h, 'apply-other');
    await other.client.get(`/me/applications/${app.id}`).then(expectStatus(404));
    await other.client.post(`/me/applications/${app.id}/withdraw`).then(expectStatus(404));
  });

  it('withdraws, then lets the candidate apply again', async () => {
    const employer = await liveJob('apply-withdraw');
    const seeker = await candidate('withdraw-seeker');
    const sent = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(201));
    const id = sent.body.data.id;

    const withdrawn = await seeker.client
      .post(`/me/applications/${id}/withdraw`)
      .then(expectStatus(200));
    expect(withdrawn.body.data).toMatchObject({ status: 'withdrawn', canWithdraw: false });
    await seeker.client.post(`/me/applications/${id}/withdraw`).then(expectStatus(409));

    const again = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, { coverNote: 'Still keen.' })
      .then(expectStatus(201));
    expect(again.body.data).toMatchObject({ id, status: 'submitted', withdrawnAt: null });
    const detail = await seeker.client.get(`/me/applications/${id}`).then(expectStatus(200));
    expect(detail.body.data.events.map((e: { type: string }) => e.type)).toEqual([
      'submitted',
      'withdrawn',
      'resubmitted',
    ]);
    const audits = await h.prisma.auditLog.count({
      where: { targetId: id, action: { in: ['application.submitted', 'application.withdrawn'] } },
    });
    expect(audits).toBe(3);
  });

  it('refuses jobs that are not live and candidates without a headline', async () => {
    const employer = await liveJob('apply-closed');
    const bare = await signUpAndLogin(h, 'apply-bare');
    await bare.client.post(`/jobs/${employer.jobId}/applications`, {}).then(expectStatus(400));

    await employer.client
      .post(`/orgs/${employer.orgId}/jobs/${employer.jobId}/actions`, { action: 'close' })
      .then(expectStatus(200));
    const seeker = await candidate('apply-closed-seeker');
    await seeker.client.post(`/jobs/${employer.jobId}/applications`, {}).then(expectStatus(404));
    await seeker.client.post(`/jobs/${randomUUID()}/applications`, {}).then(expectStatus(404));
    await new Client(h.app)
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(401));
    await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, { coverNote: 'x'.repeat(2001) })
      .then(expectStatus(422));
  });

  it('lets the employer review applicants, open one and move it through the pipeline', async () => {
    const employer = await liveJob('review-employer');
    const seeker = await candidate('review-seeker');
    const resume = await uploadDocument(seeker.client, {
      kind: 'resume',
      fileName: 'cv.pdf',
      contentType: 'application/pdf',
    });
    await seeker.client
      .put('/candidates/me/resume', { documentId: resume.id })
      .then(expectStatus(200));
    const sent = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, { coverNote: 'Ready to start.' })
      .then(expectStatus(201));
    const id = sent.body.data.id;

    const list = await employer.client
      .get(`/orgs/${employer.orgId}/applications?jobId=${employer.jobId}`)
      .then(expectStatus(200));
    expect(list.body.data).toHaveLength(1);
    expect(list.body.data[0]).toMatchObject({
      id,
      status: 'submitted',
      hasResume: true,
      candidate: { headline: 'Cashier with 3 years in retail', skills: ['Cash handling'] },
    });
    expect(list.body.meta.counts).toEqual({ submitted: 1 });

    // Opening it shows contact details, marks it as being reviewed and is audited.
    const opened = await employer.client
      .get(`/orgs/${employer.orgId}/applications/${id}`)
      .then(expectStatus(200));
    expect(opened.body.data).toMatchObject({
      status: 'screening',
      coverNote: 'Ready to start.',
      profile: { contact: { email: seeker.email } },
      resume: { fileName: 'cv.pdf' },
    });
    const resumeLink = await employer.client
      .get(`/orgs/${employer.orgId}/applications/${id}/resume`)
      .then(expectStatus(200));
    expect(resumeLink.body.data.url).toContain('http');

    const shortlisted = await employer.client
      .post(`/orgs/${employer.orgId}/applications/${id}/move`, { status: 'shortlisted' })
      .then(expectStatus(200));
    expect(shortlisted.body.data.events.map((e: { type: string }) => e.type)).toEqual([
      'submitted',
      'viewed',
      'moved',
    ]);
    await employer.client
      .post(`/orgs/${employer.orgId}/applications/${id}/move`, { status: 'withdrawn' })
      .then(expectStatus(422));

    // The candidate sees the new status.
    const mine = await seeker.client.get(`/me/applications/${id}`).then(expectStatus(200));
    expect(mine.body.data.status).toBe('shortlisted');
    const audits = await h.prisma.auditLog.count({
      where: { targetId: id, action: { in: ['org.application_viewed', 'application.moved'] } },
    });
    expect(audits).toBe(2);

    // Other organizations and read-only members.
    const stranger = await liveJob('review-stranger');
    await stranger.client.get(`/orgs/${stranger.orgId}/applications/${id}`).then(expectStatus(404));
    await stranger.client.get(`/orgs/${employer.orgId}/applications`).then(expectStatus(404));
    const viewer = await signUpAndLogin(h, 'review-viewer');
    const role = await h.prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: 'viewer', organizationId: null },
    });
    const member = await h.prisma.organizationMember.create({
      data: { organizationId: employer.orgId, userId: viewer.userId },
    });
    await h.prisma.memberRole.create({
      data: { memberId: member.id, organizationId: employer.orgId, roleId: role.id },
    });
    await viewer.client
      .post(`/orgs/${employer.orgId}/applications/${id}/move`, { status: 'hired' })
      .then(expectStatus(403));

    // After the candidate withdraws, contact details and the resume are hidden.
    await seeker.client.post(`/me/applications/${id}/withdraw`).then(expectStatus(200));
    const after = await employer.client
      .get(`/orgs/${employer.orgId}/applications/${id}`)
      .then(expectStatus(200));
    expect(after.body.data).toMatchObject({ status: 'withdrawn', resume: null, coverNote: null });
    expect(after.body.data.profile.contact).toBeNull();
    await employer.client
      .get(`/orgs/${employer.orgId}/applications/${id}/resume`)
      .then(expectStatus(404));
    await employer.client
      .post(`/orgs/${employer.orgId}/applications/${id}/move`, { status: 'hired' })
      .then(expectStatus(409));
  });
});
