-- Worldwide: places carry a country, prices and salaries carry a currency, and
-- users get UTC until their browser tells us their time zone. Rows written
-- before this migration were all in Nepal, priced in NPR.

-- Users
ALTER TABLE "identity"."users" ALTER COLUMN "timezone" SET DEFAULT 'UTC';

-- Locations: the country is now always written (from the form or the nearest town).
ALTER TABLE "geo"."locations" ALTER COLUMN "country_code" DROP NOT NULL,
  ALTER COLUMN "country_code" DROP DEFAULT;

-- Localities: worldwide gazetteer.
ALTER TABLE "geo"."localities" ADD COLUMN "country_code" CHAR(2) NOT NULL DEFAULT 'NP';
ALTER TABLE "geo"."localities" ALTER COLUMN "country_code" DROP DEFAULT;
DROP INDEX "geo"."localities_name_district_key";
CREATE UNIQUE INDEX "localities_name_district_country_code_key"
  ON "geo"."localities"("name", "district", "country_code");

-- Currencies
ALTER TABLE "jobs"."job_postings" ADD COLUMN "currency" CHAR(3) NOT NULL DEFAULT 'NPR';
ALTER TABLE "jobs"."job_postings" ALTER COLUMN "currency" SET DEFAULT 'USD';
ALTER TABLE "market"."business_listings" ADD COLUMN "currency" CHAR(3) NOT NULL DEFAULT 'NPR';
ALTER TABLE "market"."business_listings" ALTER COLUMN "currency" SET DEFAULT 'USD';
ALTER TABLE "talent"."candidate_profiles" ADD COLUMN "salary_currency" CHAR(3) NOT NULL DEFAULT 'NPR';
ALTER TABLE "talent"."candidate_profiles" ALTER COLUMN "salary_currency" SET DEFAULT 'USD';

-- Remote jobs: who may apply. Existing remote jobs meant "anywhere in Nepal".
ALTER TABLE "jobs"."job_postings" ADD COLUMN "remote_country_code" CHAR(2);
UPDATE "jobs"."job_postings" SET "remote_country_code" = 'NP' WHERE "work_mode" = 'remote';
