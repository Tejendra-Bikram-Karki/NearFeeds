import { Inject, Injectable, Logger } from '@nestjs/common';
import { isCountryCode } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { PRISMA } from '../infrastructure/database.module';

/** A place a person can pick: a town, a neighbourhood or a city anywhere. */
export interface PlaceHit {
  id: string;
  name: string;
  district: string | null;
  province: string | null;
  countryCode: string | null;
  lat: number;
  lng: number;
}

/** Address parts for a point, used to fill in a form after "use my location". */
export interface AreaNames {
  municipality: string | null;
  district: string | null;
  province: string | null;
  countryCode: string | null;
}

interface NominatimRow {
  place_id: number;
  lat: string;
  lon: string;
  name?: string;
  display_name?: string;
  address?: Record<string, string | undefined>;
}

const CACHE_MAX = 500;
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;
/** Public Nominatim allows one request a second; self-hosted ones can go faster. */
const MIN_GAP_MS = 1000;

/**
 * Worldwide place search and reverse lookup. The local gazetteer
 * (geo.localities) always answers first; a Nominatim-compatible geocoder
 * (GEOCODER_URL) fills in the rest of the world when it is configured.
 * Answers are cached in memory and requests are spaced to respect the
 * provider's usage policy. Coordinates searched for are never stored or logged.
 */
@Injectable()
export class GeocoderService {
  private readonly logger = new Logger(GeocoderService.name);
  private readonly cache = new Map<string, { at: number; value: unknown }>();
  private next = 0;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) private readonly config: ApiEnv,
  ) {}

  get enabled(): boolean {
    return Boolean(this.config.GEOCODER_URL);
  }

  /** Gazetteer matches first, then geocoder results for places it does not know. */
  async search(q: string, limit = 10): Promise<PlaceHit[]> {
    const local = await this.prisma.$queryRaw<PlaceHit[]>`
      SELECT id::text AS id, name, district, province, country_code AS "countryCode",
             ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng
      FROM geo.localities
      WHERE name ILIKE ${`%${q}%`} OR district ILIKE ${`${q}%`} OR similarity(name, ${q}) > 0.3
      ORDER BY (name ILIKE ${`${q}%`}) DESC, similarity(name, ${q}) DESC, sort_order
      LIMIT ${limit}`;
    if (local.length >= 5 || q.length < 3 || !this.enabled) return local;
    const remote = await this.remoteSearch(q, limit - local.length);
    const seen = new Set(local.map((p) => `${p.name.toLowerCase()}|${p.countryCode}`));
    return [
      ...local,
      ...remote.filter((p) => !seen.has(`${p.name.toLowerCase()}|${p.countryCode}`)),
    ];
  }

  /**
   * Town, district, region and country for a point: from the geocoder when
   * configured, else the nearest known town within 30 km (country within
   * 100 km). `locality` is the nearest gazetteer place within 30 km, which
   * feed posts attach to.
   */
  async reverse(lat: number, lng: number): Promise<AreaNames & { locality: PlaceHit | null }> {
    const rows = await this.prisma.$queryRaw<(PlaceHit & { m: number })[]>`
      SELECT id::text AS id, name, district, province, country_code AS "countryCode",
             ST_Y(point::geometry) AS lat, ST_X(point::geometry) AS lng,
             ST_Distance(point, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography) AS m
      FROM geo.localities
      WHERE ST_DWithin(point, ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography, 100000)
      ORDER BY point <-> ST_SetSRID(ST_MakePoint(${lng}, ${lat}), 4326)::geography
      LIMIT 1`;
    const near = rows[0];
    const close = Boolean(near && Number(near.m) <= 30_000);
    let locality: PlaceHit | null = null;
    if (near && close) {
      const { m: _m, ...place } = near;
      locality = place;
    }
    if (this.enabled) {
      const hit = await this.remoteReverse(lat, lng);
      if (hit)
        return { ...hit, countryCode: hit.countryCode ?? near?.countryCode ?? null, locality };
    }
    return {
      municipality: locality?.name ?? null,
      district: locality?.district ?? null,
      province: locality?.province ?? null,
      countryCode: near?.countryCode ?? null,
      locality,
    };
  }

  private async remoteSearch(q: string, limit: number): Promise<PlaceHit[]> {
    const rows = await this.call<NominatimRow[]>('search', {
      q,
      format: 'jsonv2',
      addressdetails: '1',
      limit: String(Math.max(1, Math.min(limit, 10))),
    });
    return (rows ?? []).map((r) => {
      const a = names(r.address);
      return {
        id: `osm-${r.place_id}`,
        name: r.name || a.municipality || r.display_name?.split(',')[0] || q,
        district: a.district,
        province: a.province,
        countryCode: a.countryCode,
        lat: Number(r.lat),
        lng: Number(r.lon),
      };
    });
  }

  private async remoteReverse(lat: number, lng: number): Promise<AreaNames | null> {
    // Rounded to ~100 m: enough for a town name, and cache-friendly.
    const row = await this.call<NominatimRow>('reverse', {
      lat: lat.toFixed(3),
      lon: lng.toFixed(3),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '14',
    });
    return row?.address ? names(row.address) : null;
  }

  private async call<T>(path: string, params: Record<string, string>): Promise<T | null> {
    const url = `${this.config.GEOCODER_URL!.replace(/\/$/, '')}/${path}?${new URLSearchParams(params)}`;
    const cached = this.cache.get(url);
    if (cached && Date.now() - cached.at < CACHE_TTL_MS) return cached.value as T;
    const wait = this.next - Date.now();
    this.next = Math.max(Date.now(), this.next) + MIN_GAP_MS;
    if (wait > 3000) return null; // Busy: answer from the gazetteer instead of queueing.
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': 'NearFeeds place search', 'accept-language': 'en' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) return null;
      const value = (await res.json()) as T;
      if (this.cache.size >= CACHE_MAX) this.cache.delete(this.cache.keys().next().value!);
      this.cache.set(url, { at: Date.now(), value });
      return value;
    } catch (err) {
      this.logger.warn(`Geocoder unavailable: ${(err as Error).message}`);
      return null;
    }
  }
}

/** Nominatim address parts mapped onto NearFeeds' generic address fields. */
export function names(address: Record<string, string | undefined> | undefined): AreaNames {
  const a = address ?? {};
  const cc = a['country_code']?.toUpperCase();
  return {
    municipality:
      a['city'] ?? a['town'] ?? a['village'] ?? a['municipality'] ?? a['suburb'] ?? null,
    district: a['county'] ?? a['state_district'] ?? a['city_district'] ?? null,
    province: a['state'] ?? a['province'] ?? a['region'] ?? null,
    countryCode: cc && isCountryCode(cc) ? cc : null,
  };
}
