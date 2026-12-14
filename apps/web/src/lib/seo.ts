import { APP_NAME } from '@nearfeeds/constants';
import type { PublicJob } from './types';

/** The public origin of the site, for canonical links, sitemaps and share cards. */
export function siteUrl(): string {
  return (process.env['WEB_PUBLIC_URL'] ?? 'http://localhost:3000').replace(/\/$/, '');
}

/** The API as the Next.js server reaches it. */
export function apiBase(): string {
  return (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(/\/$/, '');
}

/** Safe to embed in a <script type="application/ld+json"> tag. */
export function jsonLdString(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c');
}

/** Plain text, one line, at most `max` characters, cut at a word boundary. */
export function summary(text: string, max = 160): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  if (flat.length <= max) return flat;
  const cut = flat.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.5 ? cut.slice(0, space) : cut).replace(/[\s,.;:]+$/, '')}…`;
}

const EMPLOYMENT_TYPE: Record<string, string> = {
  full_time: 'FULL_TIME',
  part_time: 'PART_TIME',
  contract: 'CONTRACTOR',
  temporary: 'TEMPORARY',
  internship: 'INTERN',
  freelance: 'CONTRACTOR',
};

/**
 * schema.org JobPosting, so search engines can show the job in their job
 * listings. Only public fields are used; the exact workplace pin is left out.
 */
export function jobPostingJsonLd(job: PublicJob): Record<string, unknown> {
  const base = siteUrl();
  const loc = job.branch?.location ?? null;
  const hasSalary = job.salaryMin !== null || job.salaryMax !== null;
  const posting: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title: job.title,
    description: job.description,
    identifier: { '@type': 'PropertyValue', name: APP_NAME, value: job.id },
    url: `${base}/jobs/${job.id}`,
    datePosted: job.publishedAt ?? job.updatedAt,
    ...(job.expiresAt ? { validThrough: job.expiresAt } : {}),
    employmentType: EMPLOYMENT_TYPE[job.employmentType] ?? 'OTHER',
    totalJobOpenings: job.openings,
    directApply: true,
    hiringOrganization: {
      '@type': 'Organization',
      name: job.organization.name,
      url: `${base}/companies/${job.organization.slug}`,
      ...(job.organization.website ? { sameAs: job.organization.website } : {}),
    },
    ...(job.category ? { industry: job.category.name } : {}),
    ...(job.requiredSkills.length
      ? { skills: job.requiredSkills.map((s) => s.name).join(', ') }
      : {}),
    ...(job.benefits.length ? { jobBenefits: job.benefits.join(', ') } : {}),
    ...(job.minExperienceYears
      ? {
          experienceRequirements: {
            '@type': 'OccupationalExperienceRequirements',
            monthsOfExperience: job.minExperienceYears * 12,
          },
        }
      : {}),
  };

  if (job.workMode === 'remote') {
    posting['jobLocationType'] = 'TELECOMMUTE';
    posting['applicantLocationRequirements'] = {
      '@type': job.remoteDistrict ? 'AdministrativeArea' : 'Country',
      name: job.remoteDistrict ?? job.remoteProvince ?? 'Nepal',
    };
  }
  if (job.workMode !== 'remote' || loc) {
    posting['jobLocation'] = {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        ...(loc?.municipality ? { addressLocality: loc.municipality } : {}),
        ...(loc?.district || loc?.province ? { addressRegion: loc.district ?? loc.province } : {}),
        addressCountry: 'NP',
      },
    };
  }
  if (hasSalary) {
    const value: Record<string, unknown> = { '@type': 'QuantitativeValue', unitText: 'MONTH' };
    if (job.salaryMin !== null && job.salaryMax !== null && job.salaryMin !== job.salaryMax) {
      value['minValue'] = job.salaryMin;
      value['maxValue'] = job.salaryMax;
    } else {
      value['value'] = job.salaryMin ?? job.salaryMax;
    }
    posting['baseSalary'] = { '@type': 'MonetaryAmount', currency: 'NPR', value };
  }
  return posting;
}
