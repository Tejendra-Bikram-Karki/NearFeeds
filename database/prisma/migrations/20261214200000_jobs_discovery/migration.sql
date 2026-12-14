-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "jobs";

-- CreateEnum
CREATE TYPE "market"."ListingStatus" AS ENUM ('draft', 'pending_approval', 'published', 'paused', 'closed', 'rejected');

-- CreateTable
CREATE TABLE "market"."categories" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "sector_id" UUID NOT NULL,
    "parent_id" UUID,
    "slug" VARCHAR(80) NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market"."listings" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "sector_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "branch_id" UUID,
    "category_id" UUID,
    "created_by_id" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" VARCHAR(10000) NOT NULL,
    "status" "market"."ListingStatus" NOT NULL DEFAULT 'draft',
    "moderation_reason" VARCHAR(1000),
    "lifetime_days" SMALLINT NOT NULL DEFAULT 30,
    "published_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3),
    "closed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "search" tsvector GENERATED ALWAYS AS (to_tsvector('simple'::regconfig, ("title")::text || ' ' || ("description")::text)) STORED,

    CONSTRAINT "listings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "jobs"."job_postings" (
    "listing_id" UUID NOT NULL,
    "employment_type" "talent"."EmploymentType" NOT NULL,
    "work_mode" "talent"."WorkMode" NOT NULL,
    "openings" SMALLINT NOT NULL DEFAULT 1,
    "salary_min" INTEGER,
    "salary_max" INTEGER,
    "salary_visible" BOOLEAN NOT NULL DEFAULT true,
    "min_experience_years" SMALLINT,
    "education_level" "talent"."EducationLevel",
    "benefits" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "remote_district" VARCHAR(100),
    "remote_province" VARCHAR(100),

    CONSTRAINT "job_postings_pkey" PRIMARY KEY ("listing_id")
);

-- CreateTable
CREATE TABLE "jobs"."job_skills" (
    "listing_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT true,

    CONSTRAINT "job_skills_pkey" PRIMARY KEY ("listing_id","skill_id")
);

-- CreateTable
CREATE TABLE "talent"."candidate_categories" (
    "profile_id" UUID NOT NULL,
    "category_id" UUID NOT NULL,

    CONSTRAINT "candidate_categories_pkey" PRIMARY KEY ("profile_id","category_id")
);

-- CreateTable
CREATE TABLE "geo"."localities" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" VARCHAR(100) NOT NULL,
    "district" VARCHAR(100) NOT NULL,
    "province" VARCHAR(100) NOT NULL,
    "point" geography(Point, 4326) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "localities_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "categories_sector_id_slug_key" ON "market"."categories"("sector_id", "slug");

-- CreateIndex
CREATE INDEX "listings_organization_id_status_idx" ON "market"."listings"("organization_id", "status");

-- CreateIndex
CREATE INDEX "listings_status_expires_at_idx" ON "market"."listings"("status", "expires_at");

-- CreateIndex
CREATE INDEX "listings_search_idx" ON "market"."listings" USING GIN ("search");

-- CreateIndex
CREATE INDEX "listings_title_trgm_idx" ON "market"."listings" USING GIN ("title" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "job_skills_skill_id_idx" ON "jobs"."job_skills"("skill_id");

-- CreateIndex
CREATE INDEX "localities_point_idx" ON "geo"."localities" USING GIST ("point");

-- CreateIndex
CREATE INDEX "localities_name_trgm_idx" ON "geo"."localities" USING GIN ("name" gin_trgm_ops);

-- CreateIndex
CREATE UNIQUE INDEX "localities_name_district_key" ON "geo"."localities"("name", "district");

-- AddForeignKey
ALTER TABLE "market"."categories" ADD CONSTRAINT "categories_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "market"."sectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."categories" ADD CONSTRAINT "categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "market"."categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."listings" ADD CONSTRAINT "listings_sector_id_fkey" FOREIGN KEY ("sector_id") REFERENCES "market"."sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."listings" ADD CONSTRAINT "listings_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."listings" ADD CONSTRAINT "listings_organization_id_branch_id_fkey" FOREIGN KEY ("organization_id", "branch_id") REFERENCES "org"."branches"("organization_id", "id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."listings" ADD CONSTRAINT "listings_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "market"."categories"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."listings" ADD CONSTRAINT "listings_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs"."job_postings" ADD CONSTRAINT "job_postings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs"."job_skills" ADD CONSTRAINT "job_skills_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "jobs"."job_postings"("listing_id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "jobs"."job_skills" ADD CONSTRAINT "job_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "taxonomy"."skills"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_categories" ADD CONSTRAINT "candidate_categories_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_categories" ADD CONSTRAINT "candidate_categories_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "market"."categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Hand-written: checks
-- ---------------------------------------------------------------------------

ALTER TABLE "market"."listings"
  ADD CONSTRAINT "listings_lifetime_chk" CHECK ("lifetime_days" BETWEEN 7 AND 90),
  ADD CONSTRAINT "listings_published_chk" CHECK (
    "status" NOT IN ('published', 'paused') OR ("published_at" IS NOT NULL AND "expires_at" IS NOT NULL)),
  ADD CONSTRAINT "listings_closed_chk" CHECK (("status" = 'closed') = ("closed_at" IS NOT NULL));

ALTER TABLE "jobs"."job_postings"
  ADD CONSTRAINT "job_postings_openings_chk" CHECK ("openings" BETWEEN 1 AND 1000),
  ADD CONSTRAINT "job_postings_salary_chk" CHECK (
    ("salary_min" IS NULL OR "salary_min" >= 0) AND ("salary_max" IS NULL OR "salary_max" >= 0)
    AND ("salary_min" IS NULL OR "salary_max" IS NULL OR "salary_min" <= "salary_max")),
  ADD CONSTRAINT "job_postings_experience_chk" CHECK ("min_experience_years" IS NULL OR "min_experience_years" BETWEEN 0 AND 50);
