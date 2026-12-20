/** Organizations, candidate profiles and documents (M3). */

export const INVITATION_TTL_DAYS = 7;
export const MAX_ORGANIZATIONS_PER_USER = 10;
export const MAX_BRANCHES_PER_ORGANIZATION = 200;

/** Candidate locations shown to employers are snapped to this grid (metres). */
export const CANDIDATE_LOCATION_GRID_M = 500;

/** Minimum age to register and build a profile (architecture Q7 working assumption). */
export const MIN_CANDIDATE_AGE_YEARS = 18;

export const DOCUMENT_RULES = {
  resume: {
    maxBytes: 5 * 1024 * 1024,
    contentTypes: [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
  },
  verification: {
    maxBytes: 10 * 1024 * 1024,
    contentTypes: ['application/pdf', 'image/jpeg', 'image/png'],
  },
  /** Profile photo. */
  avatar: { maxBytes: 3 * 1024 * 1024, contentTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  /** Profile cover image. */
  cover: { maxBytes: 6 * 1024 * 1024, contentTypes: ['image/jpeg', 'image/png', 'image/webp'] },
  /** A photo attached to a feed post. */
  post_image: {
    maxBytes: 6 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  /** A photo of a business listing (shop, room, dish, tour). */
  listing_image: {
    maxBytes: 6 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  /** An event's poster. */
  event_poster: {
    maxBytes: 8 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp'],
  },
  /** A receipt or deposit slip for a bank transfer or other manual payment. */
  payment_proof: {
    maxBytes: 8 * 1024 * 1024,
    contentTypes: ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'],
  },
  /** A short vertical video for Earn. */
  reel_video: {
    maxBytes: 100 * 1024 * 1024,
    contentTypes: ['video/mp4', 'video/webm', 'video/quicktime'],
  },
} as const;

/** Document kinds shown as pictures to other members. */
export const IMAGE_DOCUMENT_KINDS = [
  'avatar',
  'cover',
  'post_image',
  'listing_image',
  'event_poster',
] as const;
export type DocumentKind = keyof typeof DOCUMENT_RULES;

/** Signed upload and download URLs live this long. */
export const DOCUMENT_URL_TTL_SECONDS = 5 * 60;

export const PROFILE_VISIBILITY = ['private', 'employer_discoverable', 'public'] as const;
export const AVAILABILITY = [
  'immediately',
  'within_2_weeks',
  'within_1_month',
  'within_3_months',
  'not_looking',
] as const;
export const EMPLOYMENT_TYPES = [
  'full_time',
  'part_time',
  'contract',
  'temporary',
  'internship',
  'freelance',
] as const;
export const WORK_MODES = ['on_site', 'remote', 'hybrid'] as const;
export const GENDERS = ['female', 'male', 'other', 'prefer_not_to_say'] as const;
export const EDUCATION_LEVELS = [
  'below_see',
  'see',
  'plus_two',
  'diploma',
  'bachelor',
  'master',
  'doctorate',
  'other',
] as const;
export const LANGUAGE_PROFICIENCY = ['basic', 'conversational', 'fluent', 'native'] as const;
export const ORGANIZATION_TYPES = [
  'private_company',
  'public_company',
  'ngo_ingo',
  'government',
  'educational_institution',
  'sole_proprietorship',
  'other',
] as const;
export const COMPANY_SIZES = [
  'size_1_10',
  'size_11_50',
  'size_51_200',
  'size_201_500',
  'size_501_plus',
] as const;
export const LOCATION_SOURCES = ['gps_consented', 'manual', 'map_pin'] as const;

export const LABELS = {
  visibility: {
    private: 'Private: only you',
    employer_discoverable: 'Discoverable by employers',
    public: 'Public: any signed-in user',
  },
  availability: {
    immediately: 'Immediately',
    within_2_weeks: 'Within 2 weeks',
    within_1_month: 'Within 1 month',
    within_3_months: 'Within 3 months',
    not_looking: 'Not looking right now',
  },
  employmentType: {
    full_time: 'Full-time',
    part_time: 'Part-time',
    contract: 'Contract',
    temporary: 'Temporary',
    internship: 'Internship',
    freelance: 'Freelance',
  },
  workMode: { on_site: 'On-site', remote: 'Remote', hybrid: 'Hybrid' },
  gender: {
    female: 'Female',
    male: 'Male',
    other: 'Other',
    prefer_not_to_say: 'Prefer not to say',
  },
  educationLevel: {
    below_see: 'Below SEE',
    see: 'SEE / SLC',
    plus_two: '+2 / Higher secondary',
    diploma: 'Diploma / CTEVT',
    bachelor: "Bachelor's",
    master: "Master's",
    doctorate: 'Doctorate',
    other: 'Other',
  },
  proficiency: {
    basic: 'Basic',
    conversational: 'Conversational',
    fluent: 'Fluent',
    native: 'Native',
  },
  organizationType: {
    private_company: 'Private company',
    public_company: 'Public company',
    ngo_ingo: 'NGO / INGO',
    government: 'Government',
    educational_institution: 'Educational institution',
    sole_proprietorship: 'Sole proprietorship',
    other: 'Other',
  },
  companySize: {
    size_1_10: '1 to 10 people',
    size_11_50: '11 to 50 people',
    size_51_200: '51 to 200 people',
    size_201_500: '201 to 500 people',
    size_501_plus: 'More than 500 people',
  },
  verification: {
    unverified: 'Not verified',
    pending: 'Verification in review',
    verified: 'Business Verified',
    rejected: 'Verification declined',
  },
} as const;

/**
 * Profile completeness: each item's weight, summing to 100. Completeness is
 * shown to the candidate; it is never a ranking factor.
 */
export const COMPLETENESS_WEIGHTS = {
  headline: 10,
  summary: 10,
  location: 15,
  experience: 15,
  education: 10,
  skills: 15,
  languages: 5,
  preferences: 10,
  resume: 10,
} as const;
export type CompletenessItem = keyof typeof COMPLETENESS_WEIGHTS;
