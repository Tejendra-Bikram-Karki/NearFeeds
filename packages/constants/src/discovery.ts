/** Radius stops offered in the UI, in kilometres (SRS 9.3). */
export const RADIUS_STOPS_KM = [1, 2, 5, 10, 15, 25, 50, 100] as const;
export type RadiusStopKm = (typeof RADIUS_STOPS_KM)[number];

/** Every search (jobs, places, listings) starts this close to the searcher. */
export const DEFAULT_SEARCH_RADIUS_KM = 5;

/**
 * Bounds for a custom radius, in kilometres. Searches can go past the last stop
 * with a custom distance; admins set the working limit (`discovery.max_radius_km`)
 * at or below this hard cap.
 */
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 1000;
/** The custom-distance limit until an admin changes it. */
export const DEFAULT_MAX_SEARCH_RADIUS_KM = 500;

/** Below this many results, discovery suggests the next radius stop. */
export const RADIUS_EXPANSION_THRESHOLD = 10;

/** Returns the next larger radius stop, or null when already at the largest. */
export function nextRadiusStop(currentKm: number): RadiusStopKm | null {
  return RADIUS_STOPS_KM.find((stop) => stop > currentKm) ?? null;
}

/** Clamps a requested radius into the supported range. */
export function clampRadiusKm(km: number): number {
  if (!Number.isFinite(km)) return MIN_RADIUS_KM;
  return Math.min(MAX_RADIUS_KM, Math.max(MIN_RADIUS_KM, km));
}

/** Discovery scores at most this many nearest eligible rows (architecture section 8). */
export const DISCOVERY_ELIGIBLE_LIMIT = 500;

/** Job lifetime in days (Q11): 30 by default, 7 to 90. */
export const JOB_LIFETIME_DAYS = { default: 30, min: 7, max: 90 } as const;

export const LISTING_STATUSES = [
  'draft',
  'pending_approval',
  'published',
  'paused',
  'closed',
  'rejected',
  'awaiting_payment',
  'removed',
] as const;
export type ListingStatus = (typeof LISTING_STATUSES)[number];

/** What a job looks like to people, including "expired" (published but past its date). */
export const JOB_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  published: 'Live',
  paused: 'Paused',
  closed: 'Closed',
  rejected: 'Not approved',
  expired: 'Expired',
  awaiting_payment: 'Waiting for payment',
  removed: 'Removed by NearFeeds',
} as const;

/**
 * Matching (architecture section 8). Version 1 of the scorer with the default
 * weight set from SRS section 10. Weights sum to 1.
 */
export const MATCH_ALGORITHM_VERSION = 'v1';
export const MATCH_WEIGHT_SET_VERSION = 'default-1';
export const MATCH_WEIGHTS = {
  skills: 0.3,
  proximity: 0.25,
  experience: 0.15,
  salary: 0.1,
  category: 0.1,
  education: 0.05,
  availability: 0.05,
} as const;
export type MatchFactor = keyof typeof MATCH_WEIGHTS;

/** Score bands: "strong" at 70+, "reasonable" 50 to 69; "nearby" is within half the radius. */
export const MATCH_BANDS = { strong: 70, reasonable: 50 } as const;

/** Jobs one member can keep saved at a time. */
export const SAVED_JOBS_MAX = 200;
