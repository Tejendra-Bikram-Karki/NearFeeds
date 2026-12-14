import { describe, expect, it } from 'vitest';
import { profileCompleteness } from './completeness';

const empty = {
  headline: null,
  summary: null,
  locationId: null,
  experiences: 0,
  educations: 0,
  skills: 0,
  languages: 0,
  employmentTypes: [],
  expectedSalaryMin: null,
  expectedSalaryMax: null,
  resumeDocumentId: null,
};

describe('profileCompleteness', () => {
  it('is 0 for an empty profile and lists the heaviest gaps first', () => {
    const result = profileCompleteness(empty);
    expect(result.percent).toBe(0);
    expect(result.missing.slice(0, 3)).toEqual(['location', 'experience', 'skills']);
  });

  it('is 100 when every item is filled', () => {
    expect(
      profileCompleteness({
        headline: 'Accountant',
        summary: 'x'.repeat(60),
        locationId: 'l',
        experiences: 1,
        educations: 1,
        skills: 3,
        languages: 1,
        employmentTypes: ['full_time'],
        expectedSalaryMin: 30000,
        expectedSalaryMax: null,
        resumeDocumentId: 'd',
      }),
    ).toEqual({ percent: 100, missing: [] });
  });

  it('needs three skills and a real summary', () => {
    const result = profileCompleteness({ ...empty, skills: 2, summary: 'short' });
    expect(result.missing).toContain('skills');
    expect(result.missing).toContain('summary');
  });
});
