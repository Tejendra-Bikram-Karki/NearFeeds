import { config } from 'dotenv';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createPrismaClient, type PrismaClient } from '../src';

config({ path: ['../.env', '.env'], quiet: true });

/**
 * Runs against the real PostGIS database (docker compose locally, a service
 * container in CI) after `db:deploy`. Proves the spatial foundation works the
 * way section 8 of the architecture relies on.
 */
describe('database baseline', () => {
  let prisma: PrismaClient;

  beforeAll(() => {
    const url = process.env['DATABASE_URL'];
    if (!url) throw new Error('DATABASE_URL is required for integration tests');
    prisma = createPrismaClient({ connectionString: url });
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('has PostGIS, pg_trgm and citext installed', async () => {
    const rows = await prisma.$queryRaw<{ extname: string }[]>`
      SELECT extname FROM pg_extension WHERE extname IN ('postgis', 'pg_trgm', 'citext')`;
    expect(rows.map((r) => r.extname).sort()).toEqual(['citext', 'pg_trgm', 'postgis']);
  });

  it('generates UUIDv7 values natively', async () => {
    const [row] = await prisma.$queryRaw<{ id: string }[]>`SELECT uuidv7()::text AS id`;
    expect(row?.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/,
    );
  });

  it('measures geography distances in metres and filters with ST_DWithin', async () => {
    // Balkot, Bhaktapur to Ratnapark, Kathmandu: about 6 km apart.
    const [row] = await prisma.$queryRaw<{ metres: number; within5: boolean; within10: boolean }[]>`
      WITH p AS (
        SELECT ST_SetSRID(ST_MakePoint(85.3654, 27.6727), 4326)::geography AS balkot,
               ST_SetSRID(ST_MakePoint(85.3155, 27.7041), 4326)::geography AS ratnapark
      )
      SELECT ST_Distance(balkot, ratnapark) AS metres,
             ST_DWithin(balkot, ratnapark, 5000) AS within5,
             ST_DWithin(balkot, ratnapark, 10000) AS within10
      FROM p`;
    expect(row?.metres).toBeGreaterThan(5_000);
    expect(row?.metres).toBeLessThan(7_000);
    expect(row?.within5).toBe(false);
    expect(row?.within10).toBe(true);
  });

  it('stores Phase 1 system settings with charging switched off', async () => {
    const setting = await prisma.systemSetting.findUnique({
      where: { key: 'billing.charging_enabled' },
    });
    expect(setting?.value).toBe(false);
  });
});
