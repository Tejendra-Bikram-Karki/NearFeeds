import { describe, expect, it } from 'vitest';
import {
  bandOf,
  type CandidateFacts,
  highestEducation,
  type JobFacts,
  roundedKm,
  scoreMatch,
} from './scorer';

const candidate = (over: Partial<CandidateFacts> = {}): CandidateFacts => ({
  skillIds: new Set(['a', 'b', 'c']),
  totalExperienceMonths: 48,
  hasExperienceEntries: true,
  expectedSalaryMin: 30_000,
  expectedSalaryMax: 40_000,
  categoryIds: new Set(['cat']),
  highestEducation: 'bachelor',
  availability: 'immediately',
  ...over,
});

const job = (over: Partial<JobFacts> = {}): JobFacts => ({
  requiredSkillIds: ['a', 'b'],
  preferredSkillIds: ['c'],
  minExperienceYears: 2,
  salaryMin: 35_000,
  salaryMax: 45_000,
  categoryId: 'cat',
  educationLevel: 'plus_two',
  isRemote: false,
  ...over,
});

describe('scoreMatch', () => {
  it('scores a perfect candidate at the origin as 100', () => {
    const r = scoreMatch(candidate(), job(), { meters: 0, radiusMeters: 10_000 });
    expect(r.score).toBe(100);
    expect(r.missing).toEqual([]);
    expect(r.reasons).toContain('Has 2 of 2 required skills');
  });

  it('loses proximity linearly to the edge of the radius', () => {
    const r = scoreMatch(candidate(), job(), { meters: 10_000, radiusMeters: 10_000 });
    expect(r.factors.proximity).toBe(0);
    expect(r.score).toBe(75);
  });

  it('weights required skills 0.8 and preferred 0.2', () => {
    const r = scoreMatch(candidate({ skillIds: new Set(['a']) }), job(), null);
    expect(r.factors.skills).toBeCloseTo(0.4);
  });

  it('falls to zero experience at half the minimum', () => {
    const half = scoreMatch(candidate({ totalExperienceMonths: 12 }), job(), null);
    expect(half.factors.experience).toBe(0);
    const most = scoreMatch(candidate({ totalExperienceMonths: 18 }), job(), null);
    expect(most.factors.experience).toBeCloseTo(0.5);
  });

  it('scores missing profile data as 0 and lists it', () => {
    const r = scoreMatch(
      candidate({
        skillIds: new Set(),
        hasExperienceEntries: false,
        expectedSalaryMin: null,
        expectedSalaryMax: null,
        categoryIds: new Set(),
        highestEducation: null,
      }),
      job(),
      null,
    );
    expect(r.missing).toEqual(['skills', 'experience', 'salary', 'category', 'education']);
  });

  it('gives undisclosed salaries 0.5', () => {
    expect(
      scoreMatch(candidate(), job({ salaryMin: null, salaryMax: null }), null).factors.salary,
    ).toBe(0.5);
  });

  it('rescales weights for remote jobs (no proximity)', () => {
    const r = scoreMatch(candidate(), job({ isRemote: true }), {
      meters: 50_000,
      radiusMeters: 10_000,
    });
    expect(r.factors.proximity).toBeUndefined();
    expect(r.score).toBe(100);
  });

  it('gives half credit one education level below', () => {
    expect(scoreMatch(candidate({ highestEducation: 'see' }), job(), null).factors.education).toBe(
      0.5,
    );
  });
});

describe('helpers', () => {
  it('orders bands by nearness and strength', () => {
    expect(bandOf(80, 1000, 10_000)).toBe(0);
    expect(bandOf(60, 1000, 10_000)).toBe(1);
    expect(bandOf(80, 8000, 10_000)).toBe(2);
    expect(bandOf(40, 1000, 10_000)).toBe(3);
  });
  it('rounds distances to whole km', () => {
    expect(roundedKm(400)).toBe(0);
    expect(roundedKm(2600)).toBe(3);
  });
  it('finds the highest education level', () => {
    expect(highestEducation(['see', 'bachelor', 'plus_two'])).toBe('bachelor');
    expect(highestEducation([])).toBeNull();
  });
});
