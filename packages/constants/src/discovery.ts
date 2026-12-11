/** Radius stops offered in the UI, in kilometres (SRS 9.3). */
export const RADIUS_STOPS_KM = [1, 2, 5, 10, 15, 25, 50, 100] as const;
export type RadiusStopKm = (typeof RADIUS_STOPS_KM)[number];

/** Bounds for a custom radius, in kilometres. */
export const MIN_RADIUS_KM = 1;
export const MAX_RADIUS_KM = 100;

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
