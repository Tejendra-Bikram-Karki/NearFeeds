-- Nearby job search benchmark. Loads 40k places, 40k branches and 120k open jobs
-- inside a transaction, times the query, then rolls everything back.
-- Run: psql "$DATABASE_URL" -f database/bench/nearby-jobs.sql


BEGIN;
-- Synthetic load: 30k branches spread over Nepal, 3 open jobs each.
CREATE TEMP TABLE tpl AS
  SELECT l.*, j.employment_type, j.work_mode, b.organization_id AS org
  FROM market.listings l JOIN jobs.job_postings j ON j.listing_id = l.id
  JOIN org.branches b ON b.id = l.branch_id
  WHERE l.status = 'published' AND j.work_mode = 'on_site' LIMIT 1;
CREATE TEMP TABLE newloc AS
  SELECT uuidv7() AS id, ST_SetSRID(ST_MakePoint(80.1 + random()*8, 26.4 + random()*3.8), 4326)::geography AS p
  FROM generate_series(1, 30000);
-- Denser around Kathmandu, like real life.
INSERT INTO newloc SELECT uuidv7(), ST_SetSRID(ST_MakePoint(85.2 + random()*0.3, 27.6 + random()*0.2), 4326)::geography FROM generate_series(1, 10000);
INSERT INTO geo.locations (id, point, display_point, source) SELECT id, p, p, 'manual' FROM newloc;
CREATE TEMP TABLE newbr AS SELECT uuidv7() AS id, id AS loc FROM newloc;
INSERT INTO org.branches (id, organization_id, name, location_id) SELECT nb.id, (SELECT org FROM tpl), 'Bench', nb.loc FROM newbr nb;
CREATE TEMP TABLE newl AS SELECT uuidv7() AS id, nb.id AS br FROM newbr nb, generate_series(1,3);
INSERT INTO market.listings (id, sector_id, organization_id, branch_id, category_id, created_by_id, title, description, status, published_at, expires_at)
  SELECT n.id, t.sector_id, t.organization_id, n.br, t.category_id, t.created_by_id, t.title, t.description, 'published', now(), now() + interval '20 days'
  FROM newl n, tpl t;
INSERT INTO jobs.job_postings (listing_id, employment_type, work_mode) SELECT n.id, t.employment_type, t.work_mode FROM newl n, tpl t;
ANALYZE geo.locations; ANALYZE org.branches; ANALYZE market.listings; ANALYZE jobs.job_postings;

\echo === Location-first query (as in discovery.service.ts)

EXPLAIN (ANALYZE, COSTS OFF, SUMMARY ON, TIMING OFF)
WITH near AS MATERIALIZED (
  SELECT id, ST_Distance(point, ST_SetSRID(ST_MakePoint(85.3123, 27.7153), 4326)::geography) AS m
  FROM geo.locations
  WHERE ST_DWithin(point, ST_SetSRID(ST_MakePoint(85.3123, 27.7153), 4326)::geography, 10000)
)
SELECT l.id::text AS id, near.m
FROM near
JOIN org.branches b ON b.location_id = near.id AND b.is_active
JOIN market.listings l ON l.branch_id = b.id
JOIN jobs.job_postings j ON j.listing_id = l.id
JOIN org.organizations o ON o.id = l.organization_id
WHERE l.status = 'published' AND l.expires_at > now() AND o.status = 'active'
  AND j.work_mode::text IN ('on_site','hybrid')
ORDER BY near.m LIMIT 500;
ROLLBACK;
