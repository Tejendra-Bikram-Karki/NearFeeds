import { countryFromLocale, countryName, currencyForCountry } from '@nearfeeds/constants';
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

/** The city a time zone is named after: "America/New_York" -> "New York". */
export function timeZoneCity(tz: string | null): string | null {
  const city = tz?.split('/').at(-1)?.replace(/_/g, ' ');
  return city && !/^(UTC|GMT|Etc)/i.test(city) ? city : null;
}

/** The reader's country from the browser language ("en-GB" -> "GB"), or null. */
export function browserCountry(): string | null {
  if (typeof navigator === 'undefined') return null;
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
