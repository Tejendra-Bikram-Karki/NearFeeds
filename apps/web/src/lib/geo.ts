import {
  COUNTRY_CODES,
  countryFromLocale,
  countryName,
  currencyForCountry,
  type IsoCountryCode,
} from '@nearfeeds/constants';
import { api } from './api-client';
import type { Place } from './types';

/** The browser's IANA time zone, such as "Asia/Kathmandu", or null. */
export function browserTimeZone(): string | null {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || null;
  } catch {
    return null;
  }
}

/** Older names some browsers still use for a zone's city. */
const CITY_NOW: Record<string, string> = {
  Katmandu: 'Kathmandu',
  Calcutta: 'Kolkata',
  Saigon: 'Ho Chi Minh City',
  Rangoon: 'Yangon',
  Dacca: 'Dhaka',
};

/** The city a time zone is named after: "America/New_York" -> "New York". */
export function timeZoneCity(tz: string | null): string | null {
  const city = tz?.split('/').at(-1)?.replace(/_/g, ' ');
  return city && !/^(UTC|GMT|Etc)/i.test(city) ? (CITY_NOW[city] ?? city) : null;
}

/** The country a time zone belongs to ("Asia/Kathmandu" -> "NP"), if the browser knows. */
export function countryFromTimeZone(tz: string | null): IsoCountryCode | null {
  if (!tz) return null;
  if (/^Asia\/Kath?mandu$/.test(tz)) return 'NP';
  type WithZones = Intl.Locale & { getTimeZones?: () => string[] | undefined };
  for (const code of COUNTRY_CODES) {
    try {
      if ((new Intl.Locale(`und-${code}`) as WithZones).getTimeZones?.()?.includes(tz)) return code;
    } catch {
      // A country this browser has no zones for.
    }
  }
  return null;
}

/**
 * The reader's country, or null. The time zone comes first: most phones in Nepal
 * run in "English (United States)", so the language alone would say US and
 * their own mobile number would be refused.
 */
export function browserCountry(): string | null {
  if (typeof navigator === 'undefined') return null;
  const here = countryFromTimeZone(browserTimeZone());
  if (here) return here;
  for (const l of navigator.languages ?? [navigator.language]) {
    const c = countryFromLocale(l);
    if (c) return c;
  }
  return null;
}

/** The currency a form should start with, from a place's country or the browser. */
export function defaultCurrency(countryCode?: string | null): string {
  return currencyForCountry(countryCode ?? browserCountry());
}

/** "Thamel, Kathmandu · Nepal" style label for a place hit. */
export function placeLabel(p: Pick<Place, 'name' | 'district' | 'countryCode'>): string {
  const parts = [p.name];
  if (p.district && p.district !== p.name) parts.push(p.district);
  const country = p.countryCode ? countryName(p.countryCode) : null;
  return country ? `${parts.join(', ')} · ${country}` : parts.join(', ');
}

/** Asks the browser for the device position (with the person's permission). */
export function devicePosition(): Promise<{ lat: number; lng: number; accuracyM: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('This browser cannot share its location.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Math.round(pos.coords.accuracy),
        }),
      () => reject(new Error('Location permission was not given.')),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  });
}

export interface AreaNames {
  municipality: string | null;
  district: string | null;
  province: string | null;
  countryCode: string | null;
  /** The nearest known town within 30 km, which feed posts attach to. */
  locality?: Place | null;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
/** True for places from the NearFeeds gazetteer (not raw geocoder or device hits). */
export const isKnownPlace = (p: Pick<Place, 'id'> | null | undefined) => !!p && UUID.test(p.id);

/** Names the town, region and country around a point (no coordinates are kept). */
export async function nameArea(lat: number, lng: number): Promise<AreaNames> {
  try {
    const res = await api<{ data: AreaNames }>(
      `/locations/reverse?lat=${lat.toFixed(4)}&lng=${lng.toFixed(4)}`,
    );
    return res.data;
  } catch {
    return { municipality: null, district: null, province: null, countryCode: null };
  }
}

export type NearbyResult =
  { ok: true; lat: number; lng: number } | { ok: false; reason: NearbyProblem };
/** `waiting`: the browser's permission question has not been answered yet. */
type NearbyProblem = 'denied' | 'unavailable' | 'waiting';

/** How long a page waits for a position before it shows results without one. */
export const NEARBY_PAGE_WAIT_MS = 3000;

/** Where the last shared position is kept, so each search page does not ask again. */
const NEARBY_KEY = 'nf:nearby';
/** A shared position is reused for this long (people move, but not that fast). */
const NEARBY_MAX_AGE_MS = 10 * 60_000;

/**
 * The searcher's position for a "near me" search. Asks the browser once
 * (the browser shows its own permission prompt), reuses a recent answer from
 * this tab, and never waits forever. Coarse accuracy is enough for a 5 km
 * search and is much faster and lighter on phones than GPS.
 *
 * The browser's own timeout only starts once permission is given, so a person who
 * leaves the question open would wait for good. After `waitMs` this answers
 * `waiting` instead; if they allow it later, `onLate` gets the position.
 */
export async function nearbyPosition({
  waitMs = 20_000,
  onLate,
}: {
  waitMs?: number;
  onLate?: (pos: { lat: number; lng: number }) => void;
} = {}): Promise<NearbyResult> {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return { ok: false, reason: 'unavailable' };
  }
  try {
    const saved = JSON.parse(sessionStorage.getItem(NEARBY_KEY) ?? 'null') as {
      lat: number;
      lng: number;
      at: number;
    } | null;
    if (saved && Date.now() - saved.at < NEARBY_MAX_AGE_MS) {
      return { ok: true, lat: saved.lat, lng: saved.lng };
    }
  } catch {
    // Private mode or a bad value: just ask again.
  }
  try {
    // Skip the wait when the person already said no to this site.
    const state = await navigator.permissions?.query({ name: 'geolocation' });
    if (state?.state === 'denied') return { ok: false, reason: 'denied' };
  } catch {
    // Older browsers have no Permissions API; asking still works.
  }
  return new Promise((resolve) => {
    let gaveUp = false;
    const timer = setTimeout(() => {
      gaveUp = true;
      resolve({ ok: false, reason: 'waiting' });
    }, waitMs);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        clearTimeout(timer);
        // Rounded to about 100 m: plenty for a nearby search, kinder to privacy.
        const lat = Math.round(pos.coords.latitude * 1e3) / 1e3;
        const lng = Math.round(pos.coords.longitude * 1e3) / 1e3;
        try {
          sessionStorage.setItem(NEARBY_KEY, JSON.stringify({ lat, lng, at: Date.now() }));
        } catch {
          // Storage is optional.
        }
        if (gaveUp) onLate?.({ lat, lng });
        else resolve({ ok: true, lat, lng });
      },
      (err) => {
        clearTimeout(timer);
        resolve({
          ok: false,
          reason: err.code === err.PERMISSION_DENIED ? 'denied' : 'unavailable',
        });
      },
      { enableHighAccuracy: false, timeout: 12_000, maximumAge: NEARBY_MAX_AGE_MS },
    );
  });
}

/** A short, kind sentence for why the search is not around the person. */
export function nearbyProblem(reason: NearbyProblem): string {
  if (reason === 'waiting') {
    return 'These results are not around you yet. Allow location in your browser, or pick a place.';
  }
  return reason === 'denied'
    ? 'Location is off for NearFeeds, so these results are not around you. Allow location in your browser and press "Use my location", or pick a place.'
    : 'We could not find your location just now, so these results are not around you. Press "Use my location" to try again, or pick a place.';
}
