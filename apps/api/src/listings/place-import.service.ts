import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  currencyForCountry,
  ERROR_CODES,
  isCountryCode,
} from '@nearfeeds/constants';
import { Prisma, type PrismaClient } from '@nearfeeds/database';
import type { placeImportSchema, placeRowSchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { badRequest } from '../common/errors';
import { ProblemException } from '../common/problem-details';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { PRISMA } from '../infrastructure/database.module';
import { SettingsService } from '../platform/settings.service';

type ImportInput = z.output<typeof placeImportSchema>;
type PlaceRow = z.output<typeof placeRowSchema>;
type Place = NonNullable<ReturnType<typeof placeFromOsm>>;

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

/** The organization that holds places imported from open data until a business claims them. */
export const DIRECTORY_ORG_SLUG = 'nearfeeds-directory';
const LIFETIME_DAYS = 365;

/** Overpass filters per sector. Only named places are imported. */
const FILTERS: Record<string, string[]> = {
  restaurants: ['["amenity"~"^(restaurant|cafe|fast_food|bar|pub|food_court|ice_cream)$"]["name"]'],
  stays: ['["tourism"~"^(hotel|guest_house|hostel|motel|resort|chalet|apartment)$"]["name"]'],
  shops: ['["shop"]["name"]'],
  services: [
    '["amenity"~"^(bank|clinic|doctors|dentist|veterinary|post_office|car_wash|car_rental|fuel)$"]["name"]',
    '["shop"~"^(hairdresser|beauty|laundry|dry_cleaning|car_repair|tailor|mobile_phone_repair)$"]["name"]',
  ],
  education: [
    '["amenity"~"^(school|college|university|kindergarten|language_school|driving_school|music_school|library)$"]["name"]',
  ],
};

/** Sectors filled from OpenStreetMap, in the order the admin page offers them. */
export const OSM_SECTORS = Object.keys(FILTERS);

const KIND_LABEL: Record<string, string> = {
  restaurant: 'Restaurant',
  cafe: 'Cafe',
  fast_food: 'Fast food',
  bar: 'Bar',
  pub: 'Pub',
  food_court: 'Food court',
  ice_cream: 'Ice cream shop',
  hotel: 'Hotel',
  guest_house: 'Guest house',
  hostel: 'Hostel',
  motel: 'Motel',
  resort: 'Resort',
  chalet: 'Chalet',
  apartment: 'Holiday apartment',
  bank: 'Bank',
  clinic: 'Clinic',
  doctors: 'Doctor',
  dentist: 'Dentist',
  veterinary: 'Vet',
  post_office: 'Post office',
  car_wash: 'Car wash',
  car_rental: 'Car rental',
  fuel: 'Fuel station',
  school: 'School',
  college: 'College',
  university: 'University',
  kindergarten: 'Kindergarten',
  language_school: 'Language school',
  driving_school: 'Driving school',
  music_school: 'Music school',
  library: 'Library',
};

/** Which seeded category an OpenStreetMap place falls into. */
export function categorySlug(sector: string, tags: Record<string, string>): string {
  if (sector === 'restaurants') {
    const amenity = tags['amenity'];
    const cuisine = (tags['cuisine'] ?? '').toLowerCase();
    if (amenity === 'cafe' || amenity === 'ice_cream' || /bakery|coffee/.test(cuisine)) {
      return 'cafe';
    }
    if (amenity === 'bar' || amenity === 'pub') return 'bars';
    if (amenity === 'fast_food' || /burger|pizza|chicken|sandwich/.test(cuisine)) {
      return 'fast-food';
    }
    if (/nepal|newar|thakali|momo|tibetan/.test(cuisine)) return 'nepali';
    if (/indian/.test(cuisine)) return 'indian';
    if (/chinese|asian|korean|japanese|thai|sushi/.test(cuisine)) return 'chinese-asian';
    if (/italian|continental|french|international|american|mexican/.test(cuisine)) {
      return 'continental';
    }
    return 'other';
  }
  if (sector === 'stays') {
    const t = tags['tourism'];
    if (t === 'guest_house') return 'guest-houses';
    if (t === 'hostel') return 'hostels';
    if (t === 'resort' || t === 'chalet') return 'resorts';
    return 'hotels';
  }
  if (sector === 'services') {
    const a = tags['amenity'] ?? '';
    const shop = tags['shop'] ?? '';
    if (/clinic|doctors|dentist|veterinary/.test(a)) return 'health';
    if (/bank|post_office/.test(a)) return 'finance';
    if (/fuel|car_wash|car_rental/.test(a) || shop === 'car_repair') return 'vehicles';
    if (/hairdresser|beauty/.test(shop)) return 'beauty';
    if (/laundry|dry_cleaning|tailor|repair/.test(shop)) return 'repairs';
    return 'other';
  }
  if (sector === 'education') {
    const a = tags['amenity'] ?? '';
    if (a === 'kindergarten') return 'kindergartens';
    if (a === 'school') return 'schools';
    if (a === 'college' || a === 'university') return 'colleges';
    if (/language_school|driving_school|music_school/.test(a)) return 'training';
    return 'other';
  }
  const shop = tags['shop'] ?? '';
  if (/supermarket|convenience|grocery|greengrocer|butcher|bakery|dairy/.test(shop)) {
    return 'grocery';
  }
  if (/electronics|mobile_phone|computer|appliance/.test(shop)) return 'electronics';
  if (/clothes|shoes|fashion|boutique|tailor|jewelry|bag/.test(shop)) return 'fashion';
  if (/chemist|pharmacy|medical|optician/.test(shop)) return 'pharmacy';
  if (/hardware|doityourself|paint|trade/.test(shop)) return 'hardware';
  if (/books|stationery/.test(shop)) return 'books-stationery';
  if (/furniture|interior|houseware|bed/.test(shop)) return 'furniture';
  return 'other';
}

const clip = (s: string | undefined, max: number) => (s ? s.trim().slice(0, max) || null : null);

function phone(raw: string | undefined): string | null {
  const first = raw?.split(/[;,/]/)[0]?.replace(/[^\d+]/g, '');
  return first && first.length >= 6 && first.length <= 16 ? first : null;
}

function website(raw: string | undefined): string | null {
  if (!raw) return null;
  const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    return url.length <= 300 && new URL(url).hostname.includes('.') ? url : null;
  } catch {
    return null;
  }
}

function features(tags: Record<string, string>): string[] {
  const out: string[] = [];
  if (tags['internet_access'] === 'wlan' || tags['internet_access'] === 'yes') out.push('Wi-Fi');
  if (tags['outdoor_seating'] === 'yes') out.push('Outdoor seating');
  if (tags['takeaway'] === 'yes') out.push('Takeaway');
  if (tags['delivery'] === 'yes') out.push('Delivery');
  if (tags['wheelchair'] === 'yes') out.push('Wheelchair access');
  if (tags['diet:vegetarian'] === 'yes' || tags['diet:vegetarian'] === 'only') {
    out.push('Vegetarian options');
  }
  if (tags['stars'] && /^\d$/.test(tags['stars'])) out.push(`${tags['stars']} stars`);
  if (tags['payment:cards'] === 'yes' || tags['payment:credit_cards'] === 'yes') {
    out.push('Cards accepted');
  }
  return out;
}

/** A spreadsheet row as a place. Rows are matched again on name and position (to ~10 m). */
export function placeFromRow(row: PlaceRow, categories: ReadonlySet<string>) {
  const wanted = row.category
    ?.toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
  const slug = (n: string) =>
    n
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
  return {
    externalId: `${slug(row.name).slice(0, 150)}@${row.lat.toFixed(4)},${row.lng.toFixed(4)}`,
    name: row.name,
    lat: row.lat,
    lng: row.lng,
    city: clip(row.city, 100),
    street: clip(row.address, 200),
    countryCode: null,
    description: clip(row.description, 2000) ?? `${row.name}${row.city ? ` in ${row.city}` : ''}.`,
    category: wanted && categories.has(wanted) ? wanted : 'other',
    phone: phone(row.phone),
    website: website(row.website),
    openingHours: clip(row.hours, 200),
    features: (row.features ?? '')
      .split(/[;|]/)
      .map((f) => f.trim().slice(0, 40))
      .filter(Boolean)
      .slice(0, 12),
  };
}

/** What an imported place looks like as a listing. */
export function placeFromOsm(sector: string, el: OsmElement) {
  const tags = el.tags ?? {};
  const lat = el.lat ?? el.center?.lat;
  const lng = el.lon ?? el.center?.lon;
  const name = clip(tags['name:en'] ?? tags['name'], 150);
  if (!name || lat === undefined || lng === undefined) return null;
  const kindTag = tags['amenity'] ?? tags['tourism'];
  const label =
    KIND_LABEL[kindTag ?? ''] ??
    (tags['shop'] ? (sector === 'services' ? 'Service' : 'Shop') : 'Place');
  const city = clip(tags['addr:city'] ?? tags['addr:suburb'] ?? tags['addr:place'], 100);
  const street = clip(
    [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
    200,
  );
  const cuisine = tags['cuisine']
    ?.split(';')
    .map((c) => c.trim().replace(/_/g, ' '))
    .filter(Boolean)
    .join(', ');
  const description = [
    `${label}${city ? ` in ${city}` : ''}.`,
    cuisine ? `Food: ${cuisine}.` : '',
    tags['description'] ? clip(tags['description'], 2000) : '',
    'Details come from OpenStreetMap contributors and may be out of date. If this is your business, contact NearFeeds to manage this listing.',
  ]
    .filter(Boolean)
    .join(' ');
  return {
    externalId: `${el.type}/${el.id}`,
    name,
    lat,
    lng,
    city,
    street,
    /** ISO country from the OSM address, when tagged. */
    countryCode: isCountryCode(tags['addr:country']) ? tags['addr:country']!.toUpperCase() : null,
    description,
    category: categorySlug(sector, tags),
    phone: phone(tags['phone'] ?? tags['contact:phone']),
    website: website(tags['website'] ?? tags['contact:website']),
    openingHours: clip(tags['opening_hours'], 200),
    features: features(tags),
  };
}

/**
 * Public Overpass servers, tried after any the admin configured. overpass-api.de
 * is last: it is the busiest and blocks requests from cloud networks at times.
 * See https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances
 */
export const PUBLIC_OVERPASS_URLS = [
  'https://overpass.private.coffee/api/interpreter',
  'https://maps.vk.com/osm/tools/overpass/api/interpreter',
  'https://overpass-api.de/api/interpreter',
];
/** One server may take this long before the next is tried. */
const OVERPASS_TRY_MS = 25_000;
/** All servers together; the web proxy allows two minutes. */
const OVERPASS_BUDGET_MS = 85_000;
const OVERPASS_QUERY_SECONDS = 25;

/**
 * Admin-entered servers must be public https addresses, so the setting can never
 * point the API at an internal host (localhost, private ranges, metadata service).
 */
export function isPublicHttpsUrl(value: string): boolean {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    return false;
  }
  if (url.protocol !== 'https:' || url.username || url.password) return false;
  const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal'))
    return false;
  if (/^(10|127|0)\./.test(host) || /^192\.168\./.test(host) || /^169\.254\./.test(host))
    return false;
  if (
    /^172\.(1[6-9]|2\d|3[01])\./.test(host) ||
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(host)
  )
    return false;
  if (host.includes(':')) return false; // IPv6 literals: none of the public mirrors use them.
  return host.includes('.');
}

export type OverpassOutcome = 'busy' | 'blocked' | 'slow' | 'unreachable' | 'error';

/** The Overpass query for a sector around a point. */
export function overpassQuery(
  sector: string,
  input: { lat: number; lng: number; radiusKm: number; limit: number },
) {
  const around = `(around:${Math.round(input.radiusKm * 1000)},${input.lat},${input.lng})`;
  const parts = FILTERS[sector]!.map((f) => `nwr${f}${around};`).join('');
  return `[out:json][timeout:${OVERPASS_QUERY_SECONDS}];(${parts});out tags center qt ${input.limit};`;
}

/** Explains in plain words what each server said, for the admin. */
export function describeOutcomes(
  tried: { host: string; outcome: OverpassOutcome; status?: number }[],
) {
  const words: Record<OverpassOutcome, string> = {
    busy: 'busy',
    blocked: 'refused this server',
    slow: 'too slow',
    unreachable: 'unreachable',
    error: 'answered with an error',
  };
  return tried
    .map((t) => `${t.host} ${words[t.outcome]}${t.status ? ` (${t.status})` : ''}`)
    .join(', ');
}

/**
 * Imports named places around a point from OpenStreetMap (Overpass API) into a
 * sector. Places are matched on their OSM id, so running it again refreshes
 * them instead of adding copies. They belong to the NearFeeds Directory
 * organization and go live at once; the platform admin chose the area.
 */
@Injectable()
export class PlaceImportService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) private readonly config: ApiEnv,
    private readonly audit: AuditService,
    private readonly settings: SettingsService,
  ) {}

  /** Admin-set servers first, then .env, then the public ones, without repeats. */
  private async overpassUrls(): Promise<string[]> {
    const fromAdmin = await this.settings.get<unknown>('import.overpass_urls', []);
    const admin = Array.isArray(fromAdmin)
      ? fromAdmin.filter((u): u is string => typeof u === 'string' && isPublicHttpsUrl(u))
      : [];
    // Servers set in OVERPASS_URL replace the public ones: an operator who names
    // servers (often a keyed provider) wants only those, and tests stay offline.
    const base = this.config.OVERPASS_URL.length ? this.config.OVERPASS_URL : PUBLIC_OVERPASS_URLS;
    return [...new Set([...admin, ...base])];
  }

  /**
   * Asks each Overpass server in turn. Public servers are often busy (429),
   * refuse unidentified clients (403, 406) or are slow, so each problem moves on
   * to the next server. If every server is busy, it tries once more with half
   * the area, all within a budget under the web proxy's timeout.
   */
  private async fetchOsm(
    sector: string,
    input: ImportInput,
  ): Promise<{ elements: OsmElement[]; radiusKm: number }> {
    const urls = await this.overpassUrls();
    const deadline = Date.now() + OVERPASS_BUDGET_MS;
    const tried: { host: string; outcome: OverpassOutcome; status?: number }[] = [];
    const site = this.config.WEB_PUBLIC_URL;
    const radii =
      input.radiusKm > 1 ? [input.radiusKm, Math.max(1, input.radiusKm / 2)] : [input.radiusKm];

    for (const radiusKm of radii) {
      const query = overpassQuery(sector, { ...input, radiusKm });
      for (const url of urls) {
        const left = deadline - Date.now();
        if (left < 3_000) break;
        const host = new URL(url).host;
        try {
          const res = await fetch(url, {
            method: 'POST',
            headers: {
              'content-type': 'application/x-www-form-urlencoded; charset=UTF-8',
              accept: 'application/json',
              // Overpass operators ask clients to say who they are and where they run.
              'user-agent': `NearFeeds/1.0 (directory import; +${site})`,
              referer: site,
            },
            body: new URLSearchParams({ data: query }),
            signal: AbortSignal.timeout(Math.min(left, OVERPASS_TRY_MS)),
          });
          if (res.status === 429 || res.status === 503 || res.status === 504) {
            tried.push({ host, outcome: 'busy', status: res.status });
            continue;
          }
          if (res.status === 403 || res.status === 406) {
            tried.push({ host, outcome: 'blocked', status: res.status });
            continue;
          }
          if (!res.ok) {
            tried.push({ host, outcome: 'error', status: res.status });
            continue;
          }
          const text = await res.text();
          let body: { elements?: OsmElement[]; remark?: string } | null = null;
          try {
            body = JSON.parse(text) as { elements?: OsmElement[]; remark?: string };
          } catch {
            // An HTML or XML page instead of JSON: an error page from a proxy or the server.
            tried.push({ host, outcome: 'error', status: res.status });
            continue;
          }
          // Overpass reports its own timeouts as 200 with a remark and no elements.
          if (body.remark && /timed out|runtime error|out of memory/i.test(body.remark)) {
            tried.push({ host, outcome: 'busy' });
            continue;
          }
          return { elements: body.elements ?? [], radiusKm };
        } catch (error) {
          const name = (error as { name?: string }).name;
          tried.push({
            host,
            outcome: name === 'TimeoutError' || name === 'AbortError' ? 'slow' : 'unreachable',
          });
        }
      }
      // A smaller area only helps when servers were busy or slow, not blocked or offline.
      if (!tried.some((t) => t.outcome === 'busy' || t.outcome === 'slow')) break;
    }
    throw this.unavailable(tried);
  }

  private unavailable(tried: { host: string; outcome: OverpassOutcome; status?: number }[]) {
    const allBusy =
      tried.length > 0 && tried.every((t) => t.outcome === 'busy' || t.outcome === 'slow');
    const allOffline = tried.length > 0 && tried.every((t) => t.outcome === 'unreachable');
    const detail = tried.length ? ` Servers tried: ${describeOutcomes(tried)}.` : '';
    return new ProblemException(
      HttpStatus.BAD_GATEWAY,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      allOffline
        ? `OpenStreetMap could not be reached. Check that this server can reach the internet.${detail}`
        : allBusy
          ? `OpenStreetMap servers are busy right now. Try again in a minute, or with a smaller area.${detail}`
          : `OpenStreetMap did not answer.${detail} Add another Overpass server in Admin > Settings (import.overpass_urls), or import a spreadsheet instead.`,
    );
  }

  private async directoryOrg(adminId: string): Promise<string> {
    const found = await this.prisma.organization.findUnique({
      where: { slug: DIRECTORY_ORG_SLUG },
      select: { id: true },
    });
    if (found) return found.id;
    const org = await this.prisma.organization.upsert({
      where: { slug: DIRECTORY_ORG_SLUG },
      create: {
        slug: DIRECTORY_ORG_SLUG,
        name: 'NearFeeds Directory',
        description:
          'Places listed from OpenStreetMap open data until their owners claim them. Data © OpenStreetMap contributors, ODbL.',
        website: 'https://www.openstreetmap.org/copyright',
        createdById: adminId,
      },
      update: {},
      select: { id: true },
    });
    return org.id;
  }

  private async target(sectorSlug: string) {
    const sector = await this.prisma.sector.findUnique({
      where: { slug: sectorSlug },
      select: { id: true, config: true, categories: { select: { id: true, slug: true } } },
    });
    if (!sector) throw badRequest('Unknown sector.');
    if ((sector.config as { kind?: string } | null)?.kind !== 'place') {
      throw badRequest('Places can be imported only into sectors that list places.');
    }
    return { id: sector.id, categories: new Map(sector.categories.map((c) => [c.slug, c.id])) };
  }

  /** Adds a place, or refreshes the one already imported from the same source. */
  private async upsert(
    sector: { id: string; categories: Map<string, string> },
    orgId: string,
    adminId: string,
    place: Place,
    source: 'osm' | 'csv',
  ): Promise<'created' | 'updated' | 'skipped'> {
    const now = new Date();
    const expiresAt = new Date(now.getTime() + LIFETIME_DAYS * 86_400_000);
    const details = {
      phone: place.phone,
      website: place.website,
      openingHours: place.openingHours,
      features: place.features,
    };
    const categoryId =
      sector.categories.get(place.category) ?? sector.categories.get('other') ?? null;
    const existing = await this.prisma.businessListing.findUnique({
      where: { source_externalId: { source, externalId: place.externalId } },
      select: { listingId: true, listing: { select: { status: true, sectorId: true } } },
    });
    if (existing) {
      // A place taken down by a moderator or moved to another sector stays as it is.
      if (
        existing.listing.sectorId !== sector.id ||
        !['published', 'paused'].includes(existing.listing.status)
      ) {
        return 'skipped';
      }
      await this.prisma.listing.update({
        where: { id: existing.listingId },
        data: {
          title: place.name,
          description: place.description,
          categoryId,
          expiresAt,
          business: { update: details },
        },
      });
      return 'updated';
    }
    await this.prisma.$transaction(async (tx) => {
      const pt = Prisma.sql`ST_SetSRID(ST_MakePoint(${place.lng}, ${place.lat}), 4326)::geography`;
      const loc = await tx.$queryRaw<{ id: string; countryCode: string | null }[]>`
        INSERT INTO geo.locations (point, address_line, municipality, country_code, source)
        VALUES (${pt}, ${place.street}, ${place.city},
                COALESCE(${place.countryCode}::char(2), (
                  SELECT l.country_code FROM geo.localities l
                  WHERE ST_DWithin(l.point, ${pt}, 100000)
                  ORDER BY l.point <-> ${pt} LIMIT 1)),
                'map_pin'::geo."LocationSource")
        RETURNING id::text, country_code AS "countryCode"`;
      const branch = await tx.branch.create({
        data: { organizationId: orgId, name: place.name, locationId: loc[0]!.id },
        select: { id: true },
      });
      await tx.listing.create({
        data: {
          sectorId: sector.id,
          organizationId: orgId,
          branchId: branch.id,
          categoryId,
          createdById: adminId,
          title: place.name,
          description: place.description,
          status: 'published',
          lifetimeDays: LIFETIME_DAYS,
          publishedAt: now,
          expiresAt,
          business: {
            create: {
              kind: 'place',
              currency: currencyForCountry(loc[0]!.countryCode),
              source,
              externalId: place.externalId,
              ...details,
            },
          },
        },
      });
    });
    return 'created';
  }

  async import(sectorSlug: string, adminId: string, input: ImportInput, meta: RequestMeta) {
    if (!FILTERS[sectorSlug]) {
      throw badRequest(
        'Places can be imported from OpenStreetMap into Shops, Restaurants, Stays, Services and Education only.',
      );
    }
    const sector = await this.target(sectorSlug);
    const { elements, radiusKm } = await this.fetchOsm(sectorSlug, input);
    const orgId = await this.directoryOrg(adminId);
    const counts = { created: 0, updated: 0, skipped: 0 };
    for (const el of elements.slice(0, input.limit)) {
      const place = placeFromOsm(sectorSlug, el);
      counts[place ? await this.upsert(sector, orgId, adminId, place, 'osm') : 'skipped'] += 1;
    }
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.PLACES_IMPORTED,
        actorUserId: adminId,
        organizationId: orgId,
        targetType: 'sector',
        targetId: sectorSlug,
        metadata: { ...input, usedRadiusKm: radiusKm, found: elements.length, ...counts },
      },
      meta,
    );
    return { found: elements.length, radiusKm, ...counts };
  }

  /**
   * Imports places from a spreadsheet (rows already parsed from CSV). Any sector
   * that lists places accepts them; running the same file again refreshes them.
   */
  async importRows(sectorSlug: string, adminId: string, rows: PlaceRow[], meta: RequestMeta) {
    const sector = await this.target(sectorSlug);
    const orgId = await this.directoryOrg(adminId);
    const known = new Set(sector.categories.keys());
    const counts = { created: 0, updated: 0, skipped: 0 };
    for (const row of rows) {
      counts[await this.upsert(sector, orgId, adminId, placeFromRow(row, known), 'csv')] += 1;
    }
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.PLACES_IMPORTED,
        actorUserId: adminId,
        organizationId: orgId,
        targetType: 'sector',
        targetId: sectorSlug,
        metadata: { source: 'csv', found: rows.length, ...counts },
      },
      meta,
    );
    return { found: rows.length, ...counts };
  }
}
