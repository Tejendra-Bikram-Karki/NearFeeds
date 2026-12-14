import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

describe('candidate profiles', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  it('creates an empty private profile on first visit', async () => {
    const { client } = await signUpAndLogin(h, 'cand-new');
    const res = await client.get('/candidates/me').then(expectStatus(200));
    expect(res.body.data.visibility).toBe('private');
    expect(res.body.data.completeness.percent).toBe(0);
    expect(res.body.data.completeness.missing[0]).toBe('location');
  });

  it('saves basics and refuses ages under 18', async () => {
    const { client } = await signUpAndLogin(h, 'cand-basics');
    const tooYoung = new Date();
    tooYoung.setUTCFullYear(tooYoung.getUTCFullYear() - 16);
    const young = await client.put('/candidates/me', {
      headline: 'Accountant',
      dateOfBirth: tooYoung.toISOString().slice(0, 10),
    });
    expect(young.status).toBe(422);

    const res = await client
      .put('/candidates/me', {
        headline: 'Accountant with Tally experience',
        summary: 'I keep the books for small shops in Kathmandu and know VAT filing well.',
        expectedSalaryMin: 30000,
        expectedSalaryMax: 45000,
        availability: 'within_1_month',
        employmentTypes: ['full_time', 'part_time'],
        workModes: ['on_site'],
        preferredRadiusKm: 15,
        gender: 'female',
        dateOfBirth: '1996-04-12',
      })
      .then(expectStatus(200));
    expect(res.body.data.headline).toBe('Accountant with Tally experience');
    expect(res.body.data.dateOfBirth).toBe('1996-04-12');
    expect(res.body.data.completeness.percent).toBe(30);

    const minAboveMax = await client.put('/candidates/me', {
      expectedSalaryMin: 50000,
      expectedSalaryMax: 40000,
    });
    expect(minAboveMax.status).toBe(422);
  });

  it('stores the chosen location with a snapped display point, never returning coordinates', async () => {
    const { client, userId } = await signUpAndLogin(h, 'cand-location');
    const early = await client.put('/candidates/me/visibility', {
      visibility: 'employer_discoverable',
    });
    expect(early.status).toBe(400);

    const res = await client
      .put('/candidates/me/location', { location: PLACES.balkot })
      .then(expectStatus(200));
    expect(res.body.data.location.district).toBe('Bhaktapur');
    expect(JSON.stringify(res.body)).not.toMatch(/"lat"|"lng"|27\.67|85\.36/);

    const [row] = await h.prisma.$queryRaw<{ shift: number; source: string }[]>`
      SELECT ST_Distance(l.point, l.display_point) AS shift, l.source::text AS source
      FROM talent.candidate_profiles p JOIN geo.locations l ON l.id = p.location_id
      WHERE p.user_id = ${userId}::uuid`;
    expect(row!.source).toBe('gps_consented');
    expect(row!.shift).toBeGreaterThan(0);
    expect(row!.shift).toBeLessThan(400);

    await client
      .put('/candidates/me/visibility', { visibility: 'employer_discoverable', hideContact: true })
      .then(expectStatus(200));
    expect(
      await h.prisma.auditLog.count({
        where: { action: 'candidate.visibility_changed', actorUserId: userId },
      }),
    ).toBe(1);

    // Moving replaces the old point; clearing makes the profile private again.
    await client
      .put('/candidates/me/location', { location: PLACES.basantapur })
      .then(expectStatus(200));
    const cleared = await client.delete('/candidates/me/location').then(expectStatus(200));
    expect(cleared.body.data.visibility).toBe('private');
    expect(cleared.body.data.location).toBeNull();
  });

  it('manages experience, education, skills and languages', async () => {
    const { client } = await signUpAndLogin(h, 'cand-history');
    const exp = await client
      .post('/candidates/me/experiences', {
        title: 'Junior accountant',
        companyName: 'Bhatbhateni Supermarket',
        employmentType: 'full_time',
        startDate: '2020-01-01',
        endDate: '2022-01-01',
      })
      .then(expectStatus(201));
    await client
      .post('/candidates/me/experiences', {
        title: 'Accountant',
        companyName: 'Nabil Bank',
        startDate: '2021-06-01',
        endDate: '2023-06-01',
      })
      .then(expectStatus(201));
    // Overlapping jobs count once: Jan 2020 to Jun 2023 is about 41 months.
    expect(exp.body.data.experiences).toHaveLength(1);
    const after = await client.get('/candidates/me').then(expectStatus(200));
    expect(after.body.data.totalExperienceMonths).toBeGreaterThanOrEqual(40);
    expect(after.body.data.totalExperienceMonths).toBeLessThanOrEqual(42);

    const backwards = await client.post('/candidates/me/experiences', {
      title: 'Cashier',
      companyName: 'Shop',
      startDate: '2020-05-01',
      endDate: '2020-01-01',
    });
    expect(backwards.status).toBe(422);

    const id = exp.body.data.experiences[0].id;
    await client
      .put(`/candidates/me/experiences/${id}`, {
        title: 'Junior accountant',
        companyName: 'Bhatbhateni',
        startDate: '2020-01-01',
      })
      .then(expectStatus(200));
    await client.delete(`/candidates/me/experiences/${id}`).then(expectStatus(200));

    await client
      .post('/candidates/me/educations', {
        level: 'bachelor',
        institution: 'Tribhuvan University',
        fieldOfStudy: 'Business Studies',
        startYear: 2014,
        endYear: 2018,
      })
      .then(expectStatus(201));

    const skills = await client
      .put('/candidates/me/skills', {
        skills: [{ name: 'Tally', years: 4 }, { name: 'Accounting' }, { name: 'Momo folding' }],
      })
      .then(expectStatus(200));
    expect(skills.body.data.skills.map((s: { name: string }) => s.name)).toEqual([
      'Accounting',
      'Momo folding',
      'Tally',
    ]);
    const added = await h.prisma.skill.findUniqueOrThrow({ where: { name: 'Momo folding' } });
    expect(added.isApproved).toBe(false);
    const search = await client.get('/taxonomy/skills?q=momo').then(expectStatus(200));
    expect(search.body.data).toEqual([]);

    const languages = await client
      .put('/candidates/me/languages', {
        languages: [
          { code: 'ne', proficiency: 'native' },
          { code: 'en', proficiency: 'fluent' },
        ],
      })
      .then(expectStatus(200));
    expect(languages.body.data.languages).toHaveLength(2);
    expect(
      (
        await client.put('/candidates/me/languages', {
          languages: [{ code: 'xx', proficiency: 'basic' }],
        })
      ).status,
    ).toBe(400);
  });

  it('uploads a resume through a signed URL and controls who can download it', async () => {
    const { client } = await signUpAndLogin(h, 'cand-resume');
    const tooBig = await client.post('/documents/upload-url', {
      kind: 'resume',
      fileName: 'cv.pdf',
      contentType: 'application/pdf',
      sizeBytes: 6 * 1024 * 1024,
    });
    expect(tooBig.status).toBe(422);

    // Announcing one size and uploading another is caught.
    const liar = await client
      .post('/documents/upload-url', {
        kind: 'resume',
        fileName: 'cv.pdf',
        contentType: 'application/pdf',
        sizeBytes: 5,
      })
      .then(expectStatus(201));
    expect((await client.post(`/documents/${liar.body.data.document.id}/complete`)).status).toBe(
      400,
    );

    const doc = await uploadDocument(client, {
      kind: 'resume',
      fileName: 'Asha Rai CV.pdf',
      contentType: 'application/pdf',
    });
    const withResume = await client
      .put('/candidates/me/resume', { documentId: doc.id })
      .then(expectStatus(200));
    expect(withResume.body.data.resume.fileName).toBe('Asha Rai CV.pdf');
    expect(withResume.body.data.completeness.missing).not.toContain('resume');

    await client.get(`/documents/${doc.id}/download-url`).then(expectStatus(200));
    const other = await signUpAndLogin(h, 'cand-snoop');
    expect((await other.client.get(`/documents/${doc.id}/download-url`)).status).toBe(404);
    expect((await other.client.put('/candidates/me/resume', { documentId: doc.id })).status).toBe(
      404,
    );

    await client.delete(`/documents/${doc.id}`).then(expectStatus(204));
    const gone = await client.get('/candidates/me').then(expectStatus(200));
    expect(gone.body.data.resume).toBeNull();
  });

  it('previews the profile as an employer sees it and serves public profiles', async () => {
    const { client, email } = await signUpAndLogin(h, 'cand-preview');
    await client
      .put('/candidates/me', { headline: 'Barista', gender: 'male', dateOfBirth: '1995-01-01' })
      .then(expectStatus(200));
    await client
      .put('/candidates/me/location', { location: PLACES.basantapur })
      .then(expectStatus(200));

    const preview = await client.get('/candidates/me/preview').then(expectStatus(200));
    expect(preview.body.data).not.toHaveProperty('gender');
    expect(preview.body.data).not.toHaveProperty('dateOfBirth');
    expect(preview.body.data.contact).toBeNull();
    expect(preview.body.data.area).toBe('Kathmandu, Kathmandu');

    const me = await client.get('/candidates/me').then(expectStatus(200));
    const viewer = await signUpAndLogin(h, 'cand-viewer');
    expect((await viewer.client.get(`/candidates/${me.body.data.id}`)).status).toBe(404);

    await client.put('/candidates/me/visibility', { visibility: 'public' }).then(expectStatus(200));
    const pub = await viewer.client.get(`/candidates/${me.body.data.id}`).then(expectStatus(200));
    expect(pub.body.data.headline).toBe('Barista');
    expect(JSON.stringify(pub.body)).not.toContain(email);

    await client
      .put('/candidates/me/visibility', { visibility: 'public', isPaused: true })
      .then(expectStatus(200));
    expect((await viewer.client.get(`/candidates/${me.body.data.id}`)).status).toBe(404);
  });

  it('lets a candidate block an organization', async () => {
    const employer = await signUpAndLogin(h, 'blocked-employer');
    const org = await employer.client
      .post('/orgs', { name: 'Former Employer Pvt Ltd' })
      .then(expectStatus(201));
    const { client } = await signUpAndLogin(h, 'cand-blocker');
    const blocked = await client
      .post('/candidates/me/blocked-organizations', { organizationId: org.body.data.id })
      .then(expectStatus(200));
    expect(blocked.body.data.map((o: { name: string }) => o.name)).toEqual([
      'Former Employer Pvt Ltd',
    ]);
    const after = await client
      .delete(`/candidates/me/blocked-organizations/${org.body.data.id}`)
      .then(expectStatus(200));
    expect(after.body.data).toEqual([]);
  });
});
