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
} as const;

export type SectorSlug = (typeof SECTOR_SLUGS)[keyof typeof SECTOR_SLUGS];

/**
 * What a sector lists: jobs, places (shops, restaurants, stays), offers, tours,
 * or people (Walk Together: members who opted in, never businesses).
 */
export const SECTOR_KINDS = ['job', 'place', 'offer', 'tour', 'people'] as const;
export type SectorKind = (typeof SECTOR_KINDS)[number];

/** Emoji per sector icon name, for the web. */
export const SECTOR_EMOJI: Record<string, string> = {
  briefcase: '💼',
  store: '🛍️',
  utensils: '🍜',
  bed: '🏨',
  tag: '🏷️',
  map: '🧳',
  wrench: '🔧',
  home: '🏠',
  calendar: '📅',
  'graduation-cap': '🎓',
  package: '📦',
  laptop: '💻',
  users: '👥',
  footprints: '🚶',
};

/** Sector kinds that businesses list themselves (everything except jobs). */
export const BUSINESS_KINDS = ['place', 'offer', 'tour'] as const;
export type BusinessKind = (typeof BUSINESS_KINDS)[number];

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
