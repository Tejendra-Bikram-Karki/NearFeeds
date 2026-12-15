import { describe, expect, it } from 'vitest';
import { jobPostingJsonLd, jsonLdString, summary } from './seo';
import type { PublicJob } from './types';

const job = (extra: Partial<PublicJob> = {}): PublicJob =>
  ({
    id: '0b6b1f5e-0000-4000-8000-000000000001',
    title: 'Senior Accountant',
    description: 'Keep the books.',
    status: 'published',
    displayStatus: 'published',
    moderationReason: null,
    lifetimeDays: 30,
    publishedAt: '2026-12-01T00:00:00.000Z',
    expiresAt: '2026-12-31T00:00:00.000Z',
    closedAt: null,
    updatedAt: '2026-12-01T00:00:00.000Z',
    category: { id: 'c', slug: 'accounting-finance', name: 'Accounting and finance' },
    branch: {
      id: 'b',
      name: 'Head office',
      location: {
        id: 'l',
        addressLine: null,
        ward: null,
        municipality: 'Kathmandu',
        district: 'Kathmandu',
        province: 'Bagmati',
        countryCode: 'NP',
        source: 'pin',
      },
    },
    employmentType: 'full_time',
    workMode: 'on_site',
    openings: 2,
    salaryMin: 40000,
    salaryMax: 60000,
    currency: 'NPR',
    salaryVisible: true,
    minExperienceYears: 3,
    educationLevel: null,
    benefits: ['Lunch'],
    remoteCountryCode: null,
    remoteDistrict: null,
    remoteProvince: null,
    requiredSkills: [{ id: 's', name: 'Tally' }],
    preferredSkills: [],
    organization: {
      id: 'o',
      name: 'Valley Accounts',
      slug: 'valley-accounts',
      verification: 'verified',
      website: null,
    },
    workplace: { lat: 27.7, lng: 85.3 },
    ...extra,
  }) as PublicJob;

describe('jobPostingJsonLd', () => {
  it('uses the job country and currency outside Nepal', () => {
    const ld = jobPostingJsonLd(
      job({
        currency: 'EUR',
        branch: {
          id: 'b',
          name: 'Office',
          location: {
            id: 'l',
            addressLine: null,
            ward: null,
            municipality: 'Berlin',
            district: 'Berlin',
            province: 'Berlin',
            countryCode: 'DE',
            source: 'manual',
          },
        },
      }),
    );
    expect(ld).toMatchObject({
      jobLocation: { address: { addressLocality: 'Berlin', addressCountry: 'DE' } },
      baseSalary: { currency: 'EUR' },
    });
  });

  it('names the country a remote job is open to, or the world', () => {
    const remote = { workMode: 'remote', branch: null } as const;
    expect(jobPostingJsonLd(job({ ...remote, remoteCountryCode: 'IN' }))).toMatchObject({
      applicantLocationRequirements: { '@type': 'Country', name: 'India' },
    });
    expect(jobPostingJsonLd(job(remote))).toMatchObject({
      applicantLocationRequirements: { '@type': 'Country', name: 'Worldwide' },
    });
  });

  it('describes an on-site job with a salary range and a town, never the exact pin', () => {
    const ld = jobPostingJsonLd(job());
    expect(ld).toMatchObject({
      '@type': 'JobPosting',
      employmentType: 'FULL_TIME',
      validThrough: '2026-12-31T00:00:00.000Z',
      hiringOrganization: { name: 'Valley Accounts' },
      jobLocation: { address: { addressLocality: 'Kathmandu', addressCountry: 'NP' } },
      baseSalary: {
        currency: 'NPR',
        value: { minValue: 40000, maxValue: 60000, unitText: 'MONTH' },
      },
      experienceRequirements: { monthsOfExperience: 36 },
    });
    expect(JSON.stringify(ld)).not.toContain('27.7');
  });

  it('marks remote jobs as telecommute and leaves out hidden salaries', () => {
    const ld = jobPostingJsonLd(
      job({
        workMode: 'remote',
        branch: null,
        salaryMin: null,
        salaryMax: null,
        remoteProvince: 'Koshi',
      }),
    );
    expect(ld['jobLocationType']).toBe('TELECOMMUTE');
    expect(ld['applicantLocationRequirements']).toMatchObject({ name: 'Koshi' });
    expect(ld['jobLocation']).toBeUndefined();
    expect(ld['baseSalary']).toBeUndefined();
  });
});

describe('helpers', () => {
  it('escapes script-closing text in JSON-LD', () => {
    expect(jsonLdString({ a: '</script>' })).not.toContain('</script>');
  });

  it('shortens descriptions at a word', () => {
    expect(summary('one two three four', 12)).toBe('one two…');
    expect(summary('  short\n text ')).toBe('short text');
  });
});
