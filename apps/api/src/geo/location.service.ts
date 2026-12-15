import { Inject, Injectable } from '@nestjs/common';
import { CANDIDATE_LOCATION_GRID_M } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import type { LocationInput } from '@nearfeeds/validation';
import { PRISMA } from '../infrastructure/database.module';

type Tx = Pick<PrismaClient, '$queryRaw' | '$executeRaw'>;

/** Address parts of a location. Coordinates are never returned by the API. */
export interface LocationSummary {
  id: string;
  addressLine: string | null;
  ward: string | null;
  municipality: string | null;
  district: string | null;
  province: string | null;
  /** ISO 3166-1 alpha-2; null when neither the form nor a nearby town said. */
  countryCode: string | null;
  source: string;
}

/**
 * geo.locations is written with SQL because Prisma cannot write geography
 * columns. Candidate points also get a display point snapped to a ~500 m grid
 * (in metres, via Web Mercator), so employers can only ever see an
 * approximate position. The country comes from the form, or else from the
 * nearest known town within 100 km.
 */
@Injectable()
export class LocationService {
  constructor(@Inject(PRISMA) private readonly prisma: PrismaClient) {}

  async create(input: LocationInput, options: { snap: boolean }, db: Tx = this.prisma) {
    const rows = await db.$queryRaw<{ id: string }[]>`
      INSERT INTO geo.locations
        (point, display_point, address_line, ward, municipality, district, province, country_code,
         source, accuracy_m)
      VALUES (
        ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography,
        CASE WHEN ${options.snap} THEN
          ST_Transform(ST_SnapToGrid(ST_Transform(ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326), 3857), ${CANDIDATE_LOCATION_GRID_M}::float8), 4326)::geography
        ELSE NULL END,
        ${input.addressLine ?? null}, ${input.ward ?? null}, ${input.municipality ?? null},
        ${input.district ?? null}, ${input.province ?? null},
        COALESCE(${input.countryCode ?? null}::char(2), (
          SELECT l.country_code FROM geo.localities l
          WHERE ST_DWithin(l.point, ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography, 100000)
          ORDER BY l.point <-> ST_SetSRID(ST_MakePoint(${input.lng}, ${input.lat}), 4326)::geography
          LIMIT 1)),
        ${input.source}::geo."LocationSource", ${input.accuracyM ?? null}
      )
      RETURNING id::text`;
    return rows[0]!.id;
  }

  async remove(id: string, db: Tx = this.prisma): Promise<void> {
    await db.$executeRaw`DELETE FROM geo.locations WHERE id = ${id}::uuid`;
  }

  /** Distance in metres between two stored points (for tests and diagnostics). */
  async distanceM(fromId: string, toId: string, useDisplay = false): Promise<number> {
    const rows = await this.prisma.$queryRaw<{ m: number }[]>`
      SELECT ST_Distance(
        CASE WHEN ${useDisplay} THEN a.display_point ELSE a.point END, b.point) AS m
      FROM geo.locations a, geo.locations b
      WHERE a.id = ${fromId}::uuid AND b.id = ${toId}::uuid`;
    return Number(rows[0]?.m ?? NaN);
  }
}

export const LOCATION_SUMMARY_SELECT = {
  id: true,
  addressLine: true,
  ward: true,
  municipality: true,
  district: true,
  province: true,
  countryCode: true,
  source: true,
} as const;
