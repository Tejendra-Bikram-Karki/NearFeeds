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

describe('notifications', () => {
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

  it('tells the team about new applicants and the candidate about stage changes', async () => {
    const employer = await liveJob('notify-owner');
    const hr = await teammate(employer.orgId, 'notify-hr', 'recruiter');
    const viewer = await teammate(employer.orgId, 'notify-viewer', 'viewer');
    const seeker = await candidate('notify-seeker');
    const sent = await seeker.client
      .post(`/jobs/${employer.jobId}/applications`, {})
      .then(expectStatus(201));
    const id = sent.body.data.id as string;
    const base = `/orgs/${employer.orgId}/applications/${id}`;

    // Owner and HR (who manage applications) hear about it; the viewer does not.
    const ownerList = await employer.client.get('/me/notifications').then(expectStatus(200));
    expect(ownerList.body.meta.unread).toBe(1);
    expect(ownerList.body.data[0]).toMatchObject({
      type: 'application.received',
      link: `/employer/${employer.orgId}/applicants/${id}`,
      readAt: null,
    });
    expect(ownerList.body.data[0].title).toContain('New applicant for Cashier notify-owner');
    const hrCount = await hr.client.get('/me/notifications/unread-count').then(expectStatus(200));
    expect(hrCount.body.data.unread).toBe(1);
    const viewerCount = await viewer.client
      .get('/me/notifications/unread-count')
      .then(expectStatus(200));
    expect(viewerCount.body.data.unread).toBe(0);
    const pending = await h.prisma.notification.count({
      where: { userId: employer.userId, emailStatus: 'pending' },
    });
    expect(pending).toBe(1);

    // Screening is in-app only; shortlisting is also emailed; on hold says nothing.
    await hr.client.get(base).then(expectStatus(200));
    await hr.client.post(`${base}/move`, { status: 'on_hold' }).then(expectStatus(200));
    await hr.client.post(`${base}/move`, { status: 'shortlisted' }).then(expectStatus(200));
    const mine = await h.prisma.notification.findMany({
      where: { userId: seeker.userId },
      orderBy: { id: 'asc' },
      select: { title: true, emailStatus: true, link: true },
    });
    expect(mine.map((n) => [n.title, n.emailStatus])).toEqual([
      ['Your application is being reviewed', 'skipped'],
      ["You're shortlisted for Cashier notify-owner", 'pending'],
    ]);

    // An interview invitation reaches the candidate and the interviewer.
    const people = await hr.client
      .get(`/orgs/${employer.orgId}/applications/assignees`)
      .then(expectStatus(200));
    const ownerMember = people.body.data.find(
      (p: { isMe: boolean; name: string }) => !p.isMe && p.name.includes('notify-owner'),
    );
    await hr.client
      .post(`${base}/interviews`, {
        scheduledAt: new Date(Date.now() + 86_400_000).toISOString(),
        mode: 'video',
        location: 'https://meet.example.com/abc',
        interviewerMemberId: ownerMember.memberId,
      })
      .then(expectStatus(200));
    const invite = await h.prisma.notification.findFirstOrThrow({
      where: { userId: seeker.userId, type: 'interview.scheduled' },
    });
    expect(invite.body).toContain('(video call, 30 minutes)');
    expect(invite.body).toContain('https://meet.example.com/abc');
    const forOwner = await h.prisma.notification.count({
      where: { userId: employer.userId, type: 'interview.scheduled' },
    });
    expect(forOwner).toBe(1);

    // Reading: one, then all.
    const list = await seeker.client.get('/me/notifications').then(expectStatus(200));
    expect(list.body.meta.unread).toBe(3);
    const one = await seeker.client
      .post('/me/notifications/read', { ids: [list.body.data[0].id] })
      .then(expectStatus(200));
    expect(one.body.data.unread).toBe(2);
    const all = await seeker.client.post('/me/notifications/read', {}).then(expectStatus(200));
    expect(all.body.data.unread).toBe(0);
    // Someone else's IDs do nothing.
    await employer.client
      .post('/me/notifications/read', { ids: [list.body.data[1].id] })
      .then(expectStatus(200));
    await new Client(h.app).get('/me/notifications').then(expectStatus(401));
  });
});
