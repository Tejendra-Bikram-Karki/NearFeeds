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
} as const;

export type SectorSlug = (typeof SECTOR_SLUGS)[keyof typeof SECTOR_SLUGS];

/** What a sector lists: jobs, places (shops, restaurants, stays), offers or tours. */
export const SECTOR_KINDS = ['job', 'place', 'offer', 'tour'] as const;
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
};
