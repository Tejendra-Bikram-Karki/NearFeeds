import { describe, expect, it } from 'vitest';
import { anonymisedApplicant, anonymisedJob, scrub } from './ai-anonymise';

describe('scrub', () => {
  it('removes emails, links and phone numbers but keeps short numbers', () => {
    expect(scrub('Mail ram@example.com or call +977 98-0123-4567')).toBe(
      'Mail [removed] or call [removed]',
    );
    expect(scrub('See https://ram.dev and www.ram.com.np')).toBe('See [removed] and [removed]');
    expect(scrub('3 years in 2024')).toBe('3 years in 2024');
    expect(scrub('x'.repeat(500), 10)).toHaveLength(10);
    expect(scrub({})).toBe('');
  });
});

describe('anonymisedApplicant', () => {
  const snapshot = {
    fullName: 'Sita Sharma',
    headline: 'Cashier in Patan',
    summary: 'Call me on 9801234567',
    area: 'Lalitpur',
    contact: { email: 'sita@example.com', phone: '9801234567' },
    resume: { fileName: 'sita-cv.pdf' },
    availability: 'immediately',
    employmentTypes: ['full_time'],
    workModes: ['on_site'],
    expectedSalaryMin: 25000,
    expectedSalaryMax: null,
    totalExperienceMonths: 30,
    experiences: [
      {
        title: 'Cashier',
        companyName: 'Bhatbhateni Supermarket',
        startDate: '2022-01-01',
        endDate: '2024-07-01',
        description: 'Worked with Hari Thapa',
      },
    ],
    educations: [{ level: 'plus_two', institution: 'Patan Campus', fieldOfStudy: 'Commerce' }],
    skills: [{ name: 'Cash handling' }],
    languages: [{ code: 'ne', name: 'Nepali', proficiency: 'native' }],
  };

  it('keeps only job-relevant facts', () => {
    const out = anonymisedApplicant(
      snapshot,
      [
        {
          id: 'a',
          prompt: 'Start within two weeks?',
          kind: 'yes_no',
          mustHave: true,
          ideal: 'yes',
          answer: true,
          meets: true,
        },
        {
          id: 'b',
          prompt: 'Languages?',
          kind: 'text',
          mustHave: false,
          answer: 'Ask Sita',
          meets: null,
        },
      ],
      new Date('2025-01-01'),
    );
    expect(out).toEqual({
      totalExperienceMonths: 30,
      experience: [{ role: 'Cashier', months: 30, current: false }],
      education: [{ level: 'plus_two', field: 'Commerce' }],
      skills: ['Cash handling'],
      languages: ['Nepali - native'],
      availability: 'immediately',
      wants: {
        employmentTypes: ['full_time'],
        workModes: ['on_site'],
        salaryNprPerMonth: { min: 25000, max: null },
      },
      screening: [
        {
          question: 'Start within two weeks?',
          answer: 'Yes',
          mustHave: true,
          meetsEmployerBar: true,
        },
      ],
    });
    const text = JSON.stringify(out);
    for (const secret of [
      'Sita',
      'Sharma',
      'Patan',
      'Lalitpur',
      '9801234567',
      'example.com',
      'Bhatbhateni',
      'Hari',
      'cv.pdf',
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it('copes with missing or odd fields', () => {
    expect(anonymisedApplicant({ experiences: 'nope', skills: [null, 3] }, null)).toMatchObject({
      totalExperienceMonths: 0,
      experience: [],
      skills: [],
      screening: [],
    });
  });
});

describe('anonymisedJob', () => {
  it('scrubs contact details from the job text', () => {
    const job = anonymisedJob({
      title: 'Cashier',
      description: 'Apply via hr@shop.com.np or 01-5551234.',
      employmentType: 'full_time',
      workMode: 'on_site',
      minExperienceYears: 1,
      educationLevel: null,
      requiredSkills: ['Cash handling'],
      preferredSkills: [],
    });
    expect(job.description).toBe('Apply via [removed] or [removed].');
  });
});
