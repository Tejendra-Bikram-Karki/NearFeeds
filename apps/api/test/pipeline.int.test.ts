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

describe('hiring pipeline: stages, hand-offs and interviews', () => {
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

  /** Adds a teammate to the organization with one system role. */
  async function teammate(orgId: string, label: string, roleKey: string) {
    const person = await signUpAndLogin(h, label);
    const role = await h.prisma.role.findFirstOrThrow({
      where: { scope: 'organization', key: roleKey, organizationId: null },
    });
    const member = await h.prisma.organizationMember.create({
      data: { organizationId: orgId, userId: person.userId },
    });
    await h.prisma.memberRole.create({
      data: { memberId: member.id, organizationId: orgId, roleId: role.id },
    });
    return { ...person, memberId: member.id };
  }

  it('HR screens, hands off to an interviewer, who gives feedback, then HR hires', async () => {
    const employer = await liveJob('pipe-owner');
    const hr = await teammate(employer.orgId, 'pipe-hr', 'recruiter');
    const interviewer = await teammate(employer.orgId, 'pipe-interviewer', 'interviewer');
    const viewer = await teammate(employer.orgId, 'pipe-viewer', 'viewer');
    const seeker = await candidate('pipe-seeker');
    const sent = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(201));
    const id = sent.body.data.id as string;
    const base = `/orgs/${employer.orgId}/applications/${id}`;

    // The teammates who can take applications: owner, HR and the interviewer, not the viewer.
    const people = await hr.client
      .get(`/orgs/${employer.orgId}/applications/assignees`)
      .then(expectStatus(200));
    const ids = people.body.data.map((p: { memberId: string }) => p.memberId);
    expect(ids).toContain(hr.memberId);
    expect(ids).toContain(interviewer.memberId);
    expect(ids).not.toContain(viewer.memberId);

    // The interviewer sees nothing until it is handed to them.
    const empty = await interviewer.client
      .get(`/orgs/${employer.orgId}/applications`)
      .then(expectStatus(200));
    expect(empty.body.data).toHaveLength(0);
    expect(empty.body.meta.onlyMine).toBe(true);
    await interviewer.client.get(base).then(expectStatus(404));
    // The viewer sees the pipeline but not the candidate.
    await viewer.client.get(base).then(expectStatus(403));

    // HR opens it (screening), takes it, adds a private note and puts it on hold.
    const opened = await hr.client.get(base).then(expectStatus(200));
    expect(opened.body.data.status).toBe('screening');
    await hr.client
      .post(`${base}/assign`, { memberId: hr.memberId, note: 'I will screen this one.' })
      .then(expectStatus(200));
    await hr.client
      .post(`${base}/notes`, { note: 'Good retail background, call references.' })
      .then(expectStatus(200));
    const held = await hr.client
      .post(`${base}/move`, { status: 'on_hold', note: 'Waiting for budget.' })
      .then(expectStatus(200));
    expect(held.body.data.status).toBe('on_hold');

    // The candidate never sees "on hold", notes or hand-offs.
    const seen = await seeker.client.get(`/me/applications/${id}`).then(expectStatus(200));
    expect(seen.body.data.status).toBe('screening');
    expect(JSON.stringify(seen.body.data)).not.toContain('references');
    expect(seen.body.data.events.map((e: { type: string }) => e.type)).toEqual([
      'submitted',
      'viewed',
    ]);

    // Shortlist, then schedule an interview. It is handed to the interviewer.
    await hr.client.post(`${base}/move`, { status: 'shortlisted' }).then(expectStatus(200));
    const when = new Date(Date.now() + 3 * 86_400_000).toISOString();
    await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: when,
        mode: 'in_person',
        interviewerMemberId: interviewer.memberId,
      })
      .then(expectStatus(422));
    await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: new Date(Date.now() - 86_400_000).toISOString(),
        mode: 'phone',
        interviewerMemberId: interviewer.memberId,
      })
      .then(expectStatus(422));
    await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: viewer.memberId,
      })
      .then(expectStatus(400));
    const scheduled = await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: when,
        durationMinutes: 45,
        mode: 'in_person',
        location: 'Head office, New Road',
        interviewerMemberId: interviewer.memberId,
        messageToCandidate: 'Bring your citizenship card.',
      })
      .then(expectStatus(200));
    expect(scheduled.body.data).toMatchObject({
      status: 'interview_scheduled',
      assignee: { memberId: interviewer.memberId },
      can: { schedule: false },
    });
    const interviewId = scheduled.body.data.interviews[0].id as string;
    await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: interviewer.memberId,
      })
      .then(expectStatus(409));

    // The candidate sees when and where.
    const invited = await seeker.client.get(`/me/applications/${id}`).then(expectStatus(200));
    expect(invited.body.data).toMatchObject({
      status: 'interview_scheduled',
      nextInterview: {
        mode: 'in_person',
        location: 'Head office, New Road',
        durationMinutes: 45,
        messageToCandidate: 'Bring your citizenship card.',
      },
    });

    // The interviewer now sees it in their list and gives feedback.
    const mine = await interviewer.client
      .get(`/orgs/${employer.orgId}/applications`)
      .then(expectStatus(200));
    expect(mine.body.data.map((a: { id: string }) => a.id)).toEqual([id]);
    const theirs = await interviewer.client.get(base).then(expectStatus(200));
    expect(theirs.body.data.can).toMatchObject({ move: false, assign: true });
    await interviewer.client.post(`${base}/move`, { status: 'hired' }).then(expectStatus(403));
    const done = await interviewer.client
      .post(`${base}/interviews/${interviewId}`, {
        action: 'complete',
        recommendation: 'strong_yes',
        feedback: 'Very good with customers.',
      })
      .then(expectStatus(200));
    // Back to HR, who scheduled it.
    expect(done.body.data).toMatchObject({
      status: 'interviewed',
      assignee: { memberId: hr.memberId },
    });
    await interviewer.client
      .post(`${base}/interviews/${interviewId}`, {
        action: 'complete',
        recommendation: 'yes',
        feedback: 'Again.',
      })
      .then(expectStatus(409));

    // HR reads the feedback and hires.
    const review = await hr.client.get(base).then(expectStatus(200));
    expect(review.body.data.interviews[0]).toMatchObject({
      status: 'completed',
      recommendation: 'strong_yes',
      feedback: 'Very good with customers.',
    });
    const hired = await hr.client.post(`${base}/move`, { status: 'hired' }).then(expectStatus(200));
    expect(hired.body.data.events.map((e: { type: string }) => e.type)).toEqual([
      'submitted',
      'viewed',
      'assigned',
      'note',
      'moved',
      'moved',
      'interview_scheduled',
      'interview_completed',
      'moved',
    ]);

    // The candidate's history shows status changes only, and they can no longer withdraw.
    const final = await seeker.client.get(`/me/applications/${id}`).then(expectStatus(200));
    expect(final.body.data).toMatchObject({ status: 'hired', canWithdraw: false });
    expect(JSON.stringify(final.body.data)).not.toContain('Very good');
    expect(final.body.data.events.map((e: { type: string }) => e.type)).toEqual([
      'submitted',
      'viewed',
      'moved',
      'interview_scheduled',
      'interview_completed',
      'moved',
    ]);
  });

  it('cancels interviews when the candidate withdraws or the team rejects', async () => {
    const employer = await liveJob('pipe-cancel');
    const me = await employer.client
      .get(`/orgs/${employer.orgId}/applications/assignees`)
      .then(expectStatus(200));
    const ownerMember = me.body.data[0].memberId as string;
    const when = new Date(Date.now() + 86_400_000).toISOString();

    const a = await candidate('pipe-cancel-a');
    const appA = await a.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(201));
    const baseA = `/orgs/${employer.orgId}/applications/${appA.body.data.id}`;
    await employer.client
      .post(`${baseA}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: ownerMember,
      })
      .then(expectStatus(200));
    const rejected = await employer.client
      .post(`${baseA}/move`, { status: 'rejected' })
      .then(expectStatus(200));
    expect(rejected.body.data.interviews[0].status).toBe('cancelled');
    await employer.client
      .post(`${baseA}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: ownerMember,
      })
      .then(expectStatus(409));

    const b = await candidate('pipe-cancel-b');
    const appB = await b.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(201));
    const baseB = `/orgs/${employer.orgId}/applications/${appB.body.data.id}`;
    const s = await employer.client
      .post(`${baseB}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: ownerMember,
      })
      .then(expectStatus(200));
    // Cancelling sends it back to shortlisted.
    const cancelled = await employer.client
      .post(`${baseB}/interviews/${s.body.data.interviews[0].id}`, { action: 'cancel' })
      .then(expectStatus(200));
    expect(cancelled.body.data.status).toBe('shortlisted');
    await employer.client
      .post(`${baseB}/interviews`, {
        scheduledAt: when,
        mode: 'phone',
        interviewerMemberId: ownerMember,
      })
      .then(expectStatus(200));
    await b.client.post(`/me/applications/${appB.body.data.id}/withdraw`).then(expectStatus(200));
    const left = await h.prisma.interview.findMany({
      where: { applicationId: appB.body.data.id, status: 'scheduled' },
    });
    expect(left).toHaveLength(0);
    await employer.client
      .post(`${baseB}/assign`, { memberId: ownerMember })
      .then(expectStatus(409));
  });
});
