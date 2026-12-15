import { describe, expect, it } from 'vitest';
import { placeSlug } from '../jobs/browse.service';
import { remoteArea } from '../jobs/discovery.service';
import { scoreMatch } from '../matching/scorer';
import { names } from './geocoder.service';

describe('worldwide places', () => {
  it('makes plain ASCII slugs from names with accents', () => {
    expect(placeSlug('São Paulo')).toBe('sao-paulo');
    expect(placeSlug('Bogotá')).toBe('bogota');
    expect(placeSlug('Nawalparasi West')).toBe('nawalparasi-west');
  });

  it('describes who may apply to a remote job', () => {
    expect(remoteArea(null, null, null)).toBe('Anywhere');
    expect(remoteArea(null, null, 'DE')).toBe('Anywhere in Germany');
    expect(remoteArea('Kaski', 'Gandaki', 'NP')).toBe('Kaski, Gandaki, Nepal');
  });

  it('maps geocoder address parts onto generic fields', () => {
    expect(
      names({ city: 'Lyon', county: 'Métropole de Lyon', state: 'Auvergne', country_code: 'fr' }),
    ).toEqual({
      municipality: 'Lyon',
      district: 'Métropole de Lyon',
      province: 'Auvergne',
      countryCode: 'FR',
    });
    expect(names(undefined).countryCode).toBeNull();
  });
});

describe('salaries in different currencies', () => {
  const candidate = {
    skillIds: new Set<string>(),
    totalExperienceMonths: 0,
    hasExperienceEntries: false,
    expectedSalaryMin: 50_000,
    expectedSalaryMax: null,
    categoryIds: new Set<string>(),
    highestEducation: null,
    availability: 'immediately',
  };
  const job = {
    requiredSkillIds: [],
    preferredSkillIds: [],
    minExperienceYears: null,
    salaryMin: 3000,
    salaryMax: 4000,
    categoryId: null,
    educationLevel: null,
    isRemote: true,
  };

  it('does not compare numbers across currencies', () => {
    const same = scoreMatch(
      { ...candidate, salaryCurrency: 'NPR' },
      { ...job, currency: 'NPR' },
      null,
    );
    const other = scoreMatch(
      { ...candidate, salaryCurrency: 'NPR' },
      { ...job, currency: 'USD' },
      null,
    );
    expect(other.score).toBeGreaterThan(same.score);
  });
});
