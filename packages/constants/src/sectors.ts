/** Sector slugs known to the platform (SRS Part 8). Only Jobs is active in Phase 1. */
export const SECTOR_SLUGS = {
  JOBS: 'jobs',
  SHOPS: 'shops',
  OFFERS: 'offers',
  SERVICES: 'services',
  RENTALS: 'rentals',
  EVENTS: 'events',
  EDUCATION: 'education',
  PRODUCTS: 'products',
  FREELANCE: 'freelance',
  COMMUNITY: 'community',
} as const;

export type SectorSlug = (typeof SECTOR_SLUGS)[keyof typeof SECTOR_SLUGS];
