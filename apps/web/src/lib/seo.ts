import { APP_NAME, countryName, formatMoney } from '@nearfeeds/constants';
import type { PublicJob, PublicListing } from './types';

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

/** schema.org credential categories for our education levels. */
const EDUCATION: Record<string, string> = {
  see: 'high school',
  plus_two: 'high school',
  diploma: 'associate degree',
  bachelor: 'bachelor degree',
  master: 'postgraduate degree',
  doctorate: 'postgraduate degree',
};

/** A BreadcrumbList for search results, from (name, path) pairs. */
export function breadcrumbJsonLd(items: [string, string][]): Record<string, unknown> {
  const base = siteUrl();
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map(([name, path], i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name,
      item: `${base}${path}`,
    })),
  };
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
      '@type': job.remoteDistrict || job.remoteProvince ? 'AdministrativeArea' : 'Country',
      name:
        job.remoteDistrict ??
        job.remoteProvince ??
        (job.remoteCountryCode ? countryName(job.remoteCountryCode) : 'Worldwide'),
    };
  }
  if (job.category) posting['occupationalCategory'] = job.category.name;
  if (job.educationLevel && EDUCATION[job.educationLevel]) {
    posting['educationRequirements'] = {
      '@type': 'EducationalOccupationalCredential',
      credentialCategory: EDUCATION[job.educationLevel],
    };
  }
  if (job.workMode !== 'remote' || loc) {
    posting['jobLocation'] = {
      '@type': 'Place',
      address: {
        '@type': 'PostalAddress',
        ...(loc?.municipality ? { addressLocality: loc.municipality } : {}),
        ...(loc?.district || loc?.province ? { addressRegion: loc.district ?? loc.province } : {}),
        ...(loc?.countryCode ? { addressCountry: loc.countryCode } : {}),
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
    posting['baseSalary'] = { '@type': 'MonetaryAmount', currency: job.currency, value };
  }
  return posting;
}

const PLACE_TYPE: Record<string, string> = {
  restaurants: 'Restaurant',
  stays: 'LodgingBusiness',
  shops: 'Store',
};

/**
 * schema.org markup for a business listing: a LocalBusiness subtype for
 * places, an Offer for deals and a TouristTrip for tours.
 */
export function listingJsonLd(l: PublicListing): Record<string, unknown> {
  const url = `${siteUrl()}/explore/${l.sector.slug}/${l.id}`;
  const loc = l.branch?.location;
  const address = loc
    ? {
        '@type': 'PostalAddress',
        ...(loc.addressLine ? { streetAddress: loc.addressLine } : {}),
        ...(loc.municipality ? { addressLocality: loc.municipality } : {}),
        ...(loc.district || loc.province ? { addressRegion: loc.district ?? loc.province } : {}),
        ...(loc.countryCode ? { addressCountry: loc.countryCode } : {}),
      }
    : undefined;
  const geo = l.place
    ? { '@type': 'GeoCoordinates', latitude: l.place.lat, longitude: l.place.lng }
    : undefined;
  const images = l.imageIds.map((id) => `${siteUrl()}/api/v1/listings/media/${id}`);
  const business = {
    '@type': PLACE_TYPE[l.sector.slug] ?? 'LocalBusiness',
    name: l.kind === 'place' ? l.title : l.organization.name,
    ...(address ? { address } : {}),
    ...(geo ? { geo } : {}),
    ...(l.phone ? { telephone: l.phone } : {}),
  };
  const price =
    l.priceMin !== null
      ? { price: l.priceMin, priceCurrency: l.currency }
      : l.priceMax !== null
        ? { price: l.priceMax, priceCurrency: l.currency }
        : {};
  if (l.kind === 'offer') {
    return {
      '@context': 'https://schema.org',
      '@type': 'Offer',
      name: l.title,
      description: summary(l.description, 500),
      url,
      ...(images.length ? { image: images } : {}),
      ...price,
      ...(l.startsAt ? { validFrom: l.startsAt } : {}),
      ...(l.endsAt ? { validThrough: l.endsAt } : {}),
      availability: 'https://schema.org/InStock',
      seller: business,
    };
  }
  if (l.kind === 'tour') {
    return {
      '@context': 'https://schema.org',
      '@type': 'TouristTrip',
      name: l.title,
      description: summary(l.description, 500),
      url,
      ...(images.length ? { image: images } : {}),
      provider: business,
      ...(l.priceMin !== null || l.priceMax !== null
        ? { offers: { '@type': 'Offer', ...price, url } }
        : {}),
    };
  }
  return {
    '@context': 'https://schema.org',
    ...business,
    description: summary(l.description, 500),
    url,
    ...(images.length ? { image: images } : {}),
    ...(l.openingHours ? { openingHours: l.openingHours } : {}),
    ...(l.priceMin !== null || l.priceMax !== null
      ? {
          priceRange: [l.priceMin, l.priceMax]
            .filter((n) => n !== null)
            .map((n) => formatMoney(n!, l.currency))
            .join(' - '),
        }
      : {}),
    ...(l.features.length
      ? {
          amenityFeature: l.features.map((f) => ({
            '@type': 'LocationFeatureSpecification',
            name: f,
            value: true,
          })),
        }
      : {}),
  };
}
