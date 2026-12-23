/** Sector slugs known to the platform (SRS Part 8). Jobs is open; admins switch on the rest. */
export const SECTOR_SLUGS = {
  JOBS: 'jobs',
  SHOPS: 'shops',
  RESTAURANTS: 'restaurants',
  STAYS: 'stays',
  OFFERS: 'offers',
  TOURS: 'tours',
  SERVICES: 'services',
  RENTALS: 'rentals',
  EVENTS: 'events',
  EDUCATION: 'education',
  PRODUCTS: 'products',
  FREELANCE: 'freelance',
  COMMUNITY: 'community',
  WALK: 'walk',
  EARN: 'earn',
} as const;

/**
 * What a sector lists: jobs, places (shops, restaurants, stays), offers, tours,
 * people (Walk Together: members who opted in, never businesses), or media
 * (Earn: short videos and sponsored reels), or event (Events: things to join
 * near you, hosted by people and organizations).
 */
export const SECTOR_KINDS = ['job', 'place', 'offer', 'tour', 'people', 'media', 'event'] as const;
export type SectorKind = (typeof SECTOR_KINDS)[number];

/** The icons an admin can give a sector (drawn by the web's Icon component), with their names. */
export const SECTOR_ICON_LABELS = {
  briefcase: 'Briefcase',
  store: 'Shop',
  utensils: 'Food',
  bed: 'Bed',
  tag: 'Price tag',
  map: 'Luggage',
  wrench: 'Tools',
  home: 'House',
  calendar: 'Calendar',
  'graduation-cap': 'Education',
  package: 'Parcel',
  laptop: 'Laptop',
  users: 'People',
  footprints: 'Walking',
  play: 'Video',
} as const;
export type SectorIcon = keyof typeof SECTOR_ICON_LABELS;

/** Sector kinds that businesses list themselves (everything except jobs). */
export const BUSINESS_KINDS = ['place', 'offer', 'tour'] as const;
export type BusinessKind = (typeof BUSINESS_KINDS)[number];

/** Whether businesses list things in a sector of this kind. */
export const isBusinessKind = (kind: string): kind is BusinessKind =>
  (BUSINESS_KINDS as readonly string[]).includes(kind);

export const BUSINESS_LISTING_RULES = {
  /** How long a place or tour stays up before the business renews it. */
  lifetimes: [30, 90, 180, 365],
  maxImages: 6,
  maxFeatures: 12,
  maxDiscountPercent: 95,
  pageSize: 24,
} as const;

/** What the form and cards call each kind. */
export const BUSINESS_KIND_LABELS: Record<BusinessKind, string> = {
  place: 'Place',
  offer: 'Offer',
  tour: 'Tour',
};

/** Sectors that ship with NearFeeds. Admins can switch them off, but not delete them. */
export const BUILT_IN_SECTOR_SLUGS: readonly string[] = Object.values(SECTOR_SLUGS);

/** Kinds of extra fields an admin can add to a sector's listings. */
export const SECTOR_FIELD_TYPES = [
  'text',
  'long_text',
  'number',
  'yes_no',
  'choice',
  'date',
  'link',
  'multi_choice',
  'email',
  'phone',
  'time',
] as const;
export type SectorFieldType = (typeof SECTOR_FIELD_TYPES)[number];

export const SECTOR_FIELD_TYPE_LABELS: Record<SectorFieldType, string> = {
  text: 'Short text',
  long_text: 'Paragraph',
  number: 'Number',
  yes_no: 'Yes or no',
  choice: 'Pick from a list',
  date: 'Date',
  link: 'Web link',
  multi_choice: 'Pick several from a list',
  email: 'Email address',
  phone: 'Phone number',
  time: 'Time of day',
};

/** Field types that need a list of choices. */
export const CHOICE_FIELD_TYPES: readonly SectorFieldType[] = ['choice', 'multi_choice'];

export const SECTOR_FIELD_RULES = {
  maxFields: 30,
  maxOptions: 30,
  maxTextLength: 200,
  maxLongTextLength: 2000,
} as const;

/** One extra field that listings in a sector carry, defined by a platform admin. */
export interface SectorField {
  key: string;
  label: string;
  type: SectorFieldType;
  required: boolean;
  options: string[];
  help: string | null;
  showOnCard: boolean;
}

export type SectorFieldValue = string | number | boolean;
