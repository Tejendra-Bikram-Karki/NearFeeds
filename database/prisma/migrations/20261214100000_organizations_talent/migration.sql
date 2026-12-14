-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "geo";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "org";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "talent";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "taxonomy";

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "trust";

-- CreateEnum
CREATE TYPE "org"."OrganizationType" AS ENUM ('private_company', 'public_company', 'ngo_ingo', 'government', 'educational_institution', 'sole_proprietorship', 'other');

-- CreateEnum
CREATE TYPE "org"."CompanySize" AS ENUM ('size_1_10', 'size_11_50', 'size_51_200', 'size_201_500', 'size_501_plus');

-- CreateEnum
CREATE TYPE "org"."OrganizationStatus" AS ENUM ('active', 'suspended', 'closed');

-- CreateEnum
CREATE TYPE "org"."OrganizationVerification" AS ENUM ('unverified', 'pending', 'verified', 'rejected');

-- CreateEnum
CREATE TYPE "org"."MemberStatus" AS ENUM ('active', 'removed');

-- CreateEnum
CREATE TYPE "geo"."LocationSource" AS ENUM ('gps_consented', 'manual', 'map_pin', 'geocoded', 'branch');

-- CreateEnum
CREATE TYPE "talent"."ProfileVisibility" AS ENUM ('private', 'employer_discoverable', 'public');

-- CreateEnum
CREATE TYPE "talent"."Availability" AS ENUM ('immediately', 'within_2_weeks', 'within_1_month', 'within_3_months', 'not_looking');

-- CreateEnum
CREATE TYPE "talent"."EmploymentType" AS ENUM ('full_time', 'part_time', 'contract', 'temporary', 'internship', 'freelance');

-- CreateEnum
CREATE TYPE "talent"."WorkMode" AS ENUM ('on_site', 'remote', 'hybrid');

-- CreateEnum
CREATE TYPE "talent"."Gender" AS ENUM ('female', 'male', 'other', 'prefer_not_to_say');

-- CreateEnum
CREATE TYPE "talent"."EducationLevel" AS ENUM ('below_see', 'see', 'plus_two', 'diploma', 'bachelor', 'master', 'doctorate', 'other');

-- CreateEnum
CREATE TYPE "talent"."LanguageProficiency" AS ENUM ('basic', 'conversational', 'fluent', 'native');

-- CreateEnum
CREATE TYPE "talent"."DocumentKind" AS ENUM ('resume', 'verification');

-- CreateEnum
CREATE TYPE "talent"."DocumentStatus" AS ENUM ('pending', 'ready', 'deleted');

-- CreateEnum
CREATE TYPE "trust"."VerificationRequestStatus" AS ENUM ('pending', 'approved', 'rejected', 'withdrawn');

-- CreateTable
CREATE TABLE "access"."member_roles" (
    "member_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "granted_by" UUID,
    "granted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_roles_pkey" PRIMARY KEY ("member_id","role_id")
);

-- CreateTable
CREATE TABLE "org"."organizations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "slug" CITEXT NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "legal_name" VARCHAR(200),
    "type" "org"."OrganizationType" NOT NULL DEFAULT 'private_company',
    "industry" VARCHAR(100),
    "size" "org"."CompanySize",
    "description" VARCHAR(5000),
    "website" VARCHAR(300),
    "email" CITEXT,
    "phone" VARCHAR(16),
    "pan_number" VARCHAR(20),
    "registration_number" VARCHAR(50),
    "founded_year" SMALLINT,
    "status" "org"."OrganizationStatus" NOT NULL DEFAULT 'active',
    "status_reason" VARCHAR(500),
    "verification" "org"."OrganizationVerification" NOT NULL DEFAULT 'unverified',
    "verified_at" TIMESTAMPTZ(3),
    "created_by_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMPTZ(3),

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org"."branches" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(150) NOT NULL,
    "location_id" UUID NOT NULL,
    "phone" VARCHAR(16),
    "email" CITEXT,
    "is_headquarters" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "branches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org"."organization_members" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "org"."MemberStatus" NOT NULL DEFAULT 'active',
    "title" VARCHAR(100),
    "joined_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(3),

    CONSTRAINT "organization_members_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "org"."member_invitations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "role_id" UUID NOT NULL,
    "token_hash" CHAR(64) NOT NULL,
    "invited_by_id" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "accepted_at" TIMESTAMPTZ(3),
    "accepted_by_id" UUID,
    "revoked_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "member_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "geo"."locations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "point" geography(Point, 4326) NOT NULL,
    "display_point" geography(Point, 4326),
    "address_line" VARCHAR(200),
    "ward" VARCHAR(20),
    "municipality" VARCHAR(100),
    "district" VARCHAR(100),
    "province" VARCHAR(100),
    "country_code" CHAR(2) NOT NULL DEFAULT 'NP',
    "source" "geo"."LocationSource" NOT NULL,
    "accuracy_m" INTEGER,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxonomy"."skills" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "name" CITEXT NOT NULL,
    "is_approved" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "taxonomy"."languages" (
    "code" VARCHAR(8) NOT NULL,
    "name" VARCHAR(60) NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "languages_pkey" PRIMARY KEY ("code")
);

-- CreateTable
CREATE TABLE "talent"."candidate_profiles" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "headline" VARCHAR(150),
    "summary" VARCHAR(3000),
    "expected_salary_min" INTEGER,
    "expected_salary_max" INTEGER,
    "availability" "talent"."Availability" NOT NULL DEFAULT 'immediately',
    "employment_types" "talent"."EmploymentType"[],
    "work_modes" "talent"."WorkMode"[],
    "preferred_radius_km" SMALLINT NOT NULL DEFAULT 10,
    "location_id" UUID,
    "visibility" "talent"."ProfileVisibility" NOT NULL DEFAULT 'private',
    "is_paused" BOOLEAN NOT NULL DEFAULT false,
    "hide_contact" BOOLEAN NOT NULL DEFAULT true,
    "gender" "talent"."Gender",
    "date_of_birth" DATE,
    "resume_document_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "candidate_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent"."experiences" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "profile_id" UUID NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "company_name" VARCHAR(150) NOT NULL,
    "employment_type" "talent"."EmploymentType",
    "location" VARCHAR(150),
    "start_date" DATE NOT NULL,
    "end_date" DATE,
    "description" VARCHAR(3000),

    CONSTRAINT "experiences_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent"."educations" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "profile_id" UUID NOT NULL,
    "level" "talent"."EducationLevel" NOT NULL,
    "institution" VARCHAR(200) NOT NULL,
    "field_of_study" VARCHAR(150),
    "start_year" SMALLINT,
    "end_year" SMALLINT,
    "grade" VARCHAR(50),

    CONSTRAINT "educations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "talent"."candidate_skills" (
    "profile_id" UUID NOT NULL,
    "skill_id" UUID NOT NULL,
    "years" SMALLINT,

    CONSTRAINT "candidate_skills_pkey" PRIMARY KEY ("profile_id","skill_id")
);

-- CreateTable
CREATE TABLE "talent"."candidate_languages" (
    "profile_id" UUID NOT NULL,
    "language_code" VARCHAR(8) NOT NULL,
    "proficiency" "talent"."LanguageProficiency" NOT NULL,

    CONSTRAINT "candidate_languages_pkey" PRIMARY KEY ("profile_id","language_code")
);

-- CreateTable
CREATE TABLE "talent"."employer_blocks" (
    "profile_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "employer_blocks_pkey" PRIMARY KEY ("profile_id","organization_id")
);

-- CreateTable
CREATE TABLE "talent"."documents" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "owner_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "kind" "talent"."DocumentKind" NOT NULL,
    "file_name" VARCHAR(200) NOT NULL,
    "content_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "status" "talent"."DocumentStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "uploaded_at" TIMESTAMPTZ(3),
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trust"."verification_requests" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "status" "trust"."VerificationRequestStatus" NOT NULL DEFAULT 'pending',
    "submitted_by_id" UUID NOT NULL,
    "note" VARCHAR(1000),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "decision_reason" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "verification_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "trust"."verification_request_documents" (
    "request_id" UUID NOT NULL,
    "document_id" UUID NOT NULL,

    CONSTRAINT "verification_request_documents_pkey" PRIMARY KEY ("request_id","document_id")
);

-- CreateIndex
CREATE INDEX "member_roles_organization_id_idx" ON "access"."member_roles"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "organizations_slug_key" ON "org"."organizations"("slug");

-- CreateIndex
CREATE INDEX "branches_organization_id_idx" ON "org"."branches"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "branches_organization_id_id_key" ON "org"."branches"("organization_id", "id");

-- CreateIndex
CREATE INDEX "organization_members_user_id_idx" ON "org"."organization_members"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_members_organization_id_user_id_key" ON "org"."organization_members"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_members_organization_id_id_key" ON "org"."organization_members"("organization_id", "id");

-- CreateIndex
CREATE UNIQUE INDEX "member_invitations_token_hash_key" ON "org"."member_invitations"("token_hash");

-- CreateIndex
CREATE INDEX "member_invitations_organization_id_idx" ON "org"."member_invitations"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "member_invitations_open_key" ON "org"."member_invitations"("organization_id", "email") WHERE (accepted_at IS NULL AND revoked_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "skills_name_key" ON "taxonomy"."skills"("name");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_profiles_user_id_key" ON "talent"."candidate_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "candidate_profiles_resume_document_id_key" ON "talent"."candidate_profiles"("resume_document_id");

-- CreateIndex
CREATE INDEX "experiences_profile_id_idx" ON "talent"."experiences"("profile_id");

-- CreateIndex
CREATE INDEX "educations_profile_id_idx" ON "talent"."educations"("profile_id");

-- CreateIndex
CREATE INDEX "candidate_skills_skill_id_idx" ON "talent"."candidate_skills"("skill_id");

-- CreateIndex
CREATE UNIQUE INDEX "documents_storage_key_key" ON "talent"."documents"("storage_key");

-- CreateIndex
CREATE INDEX "documents_owner_user_id_kind_idx" ON "talent"."documents"("owner_user_id", "kind");

-- CreateIndex
CREATE INDEX "verification_requests_status_created_at_idx" ON "trust"."verification_requests"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "verification_requests_one_pending_key" ON "trust"."verification_requests"("organization_id") WHERE (status = 'pending');

-- AddForeignKey
ALTER TABLE "access"."roles" ADD CONSTRAINT "roles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access"."member_roles" ADD CONSTRAINT "member_roles_organization_id_member_id_fkey" FOREIGN KEY ("organization_id", "member_id") REFERENCES "org"."organization_members"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "access"."member_roles" ADD CONSTRAINT "member_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "access"."roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."organizations" ADD CONSTRAINT "organizations_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "identity"."users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."branches" ADD CONSTRAINT "branches_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."branches" ADD CONSTRAINT "branches_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "geo"."locations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."organization_members" ADD CONSTRAINT "organization_members_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."organization_members" ADD CONSTRAINT "organization_members_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."member_invitations" ADD CONSTRAINT "member_invitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."member_invitations" ADD CONSTRAINT "member_invitations_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "access"."roles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "org"."member_invitations" ADD CONSTRAINT "member_invitations_invited_by_id_fkey" FOREIGN KEY ("invited_by_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_profiles" ADD CONSTRAINT "candidate_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_profiles" ADD CONSTRAINT "candidate_profiles_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "geo"."locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_profiles" ADD CONSTRAINT "candidate_profiles_resume_document_id_fkey" FOREIGN KEY ("resume_document_id") REFERENCES "talent"."documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."experiences" ADD CONSTRAINT "experiences_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."educations" ADD CONSTRAINT "educations_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_skills" ADD CONSTRAINT "candidate_skills_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_skills" ADD CONSTRAINT "candidate_skills_skill_id_fkey" FOREIGN KEY ("skill_id") REFERENCES "taxonomy"."skills"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_languages" ADD CONSTRAINT "candidate_languages_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."candidate_languages" ADD CONSTRAINT "candidate_languages_language_code_fkey" FOREIGN KEY ("language_code") REFERENCES "taxonomy"."languages"("code") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."employer_blocks" ADD CONSTRAINT "employer_blocks_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."employer_blocks" ADD CONSTRAINT "employer_blocks_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."documents" ADD CONSTRAINT "documents_owner_user_id_fkey" FOREIGN KEY ("owner_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "talent"."documents" ADD CONSTRAINT "documents_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust"."verification_requests" ADD CONSTRAINT "verification_requests_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust"."verification_request_documents" ADD CONSTRAINT "verification_request_documents_request_id_fkey" FOREIGN KEY ("request_id") REFERENCES "trust"."verification_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "trust"."verification_request_documents" ADD CONSTRAINT "verification_request_documents_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "talent"."documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written: spatial indexes, checks and tenant rules Prisma cannot express
-- ---------------------------------------------------------------------------

CREATE INDEX "locations_point_gist" ON "geo"."locations" USING GIST ("point");
CREATE INDEX "locations_display_point_gist" ON "geo"."locations" USING GIST ("display_point");

ALTER TABLE "geo"."locations"
  ADD CONSTRAINT "locations_accuracy_chk" CHECK ("accuracy_m" IS NULL OR "accuracy_m" >= 0);

-- Only organization roles can belong to an organization.
ALTER TABLE "access"."roles"
  ADD CONSTRAINT "roles_org_scope_chk" CHECK ("organization_id" IS NULL OR "scope" = 'organization');

ALTER TABLE "org"."organizations"
  ADD CONSTRAINT "organizations_slug_chk" CHECK ("slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' AND length("slug") BETWEEN 3 AND 60),
  ADD CONSTRAINT "organizations_phone_e164_chk" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$'),
  ADD CONSTRAINT "organizations_founded_year_chk" CHECK ("founded_year" IS NULL OR "founded_year" BETWEEN 1800 AND 2100),
  ADD CONSTRAINT "organizations_closed_chk" CHECK (("status" = 'closed') = ("closed_at" IS NOT NULL));

ALTER TABLE "org"."branches"
  ADD CONSTRAINT "branches_phone_e164_chk" CHECK ("phone" IS NULL OR "phone" ~ '^\+[1-9][0-9]{7,14}$');

-- One headquarters per organization.
CREATE UNIQUE INDEX "branches_one_headquarters_key" ON "org"."branches" ("organization_id") WHERE "is_headquarters";

ALTER TABLE "talent"."candidate_profiles"
  ADD CONSTRAINT "candidate_profiles_salary_chk" CHECK (
    ("expected_salary_min" IS NULL OR "expected_salary_min" >= 0) AND
    ("expected_salary_max" IS NULL OR "expected_salary_max" >= 0) AND
    ("expected_salary_min" IS NULL OR "expected_salary_max" IS NULL OR "expected_salary_min" <= "expected_salary_max")),
  ADD CONSTRAINT "candidate_profiles_radius_chk" CHECK ("preferred_radius_km" BETWEEN 1 AND 100);

ALTER TABLE "talent"."experiences"
  ADD CONSTRAINT "experiences_dates_chk" CHECK ("end_date" IS NULL OR "end_date" >= "start_date");

ALTER TABLE "talent"."educations"
  ADD CONSTRAINT "educations_years_chk" CHECK ("start_year" IS NULL OR "end_year" IS NULL OR "end_year" >= "start_year");

ALTER TABLE "talent"."candidate_skills"
  ADD CONSTRAINT "candidate_skills_years_chk" CHECK ("years" IS NULL OR "years" BETWEEN 0 AND 60);

ALTER TABLE "talent"."documents"
  ADD CONSTRAINT "documents_size_chk" CHECK ("size_bytes" > 0),
  ADD CONSTRAINT "documents_org_kind_chk" CHECK (("kind" = 'verification') = ("organization_id" IS NOT NULL));

-- A member can only hold organization roles that are system roles or this
-- organization's own custom roles.
CREATE FUNCTION "access"."assert_member_role"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  r RECORD;
BEGIN
  SELECT "scope", "organization_id" INTO r FROM "access"."roles" WHERE "id" = NEW."role_id";
  IF r IS NULL OR r."scope" <> 'organization'
     OR (r."organization_id" IS NOT NULL AND r."organization_id" <> NEW."organization_id") THEN
    RAISE EXCEPTION 'role % is not available to organization %', NEW."role_id", NEW."organization_id"
      USING ERRCODE = 'check_violation';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER "member_roles_scope_trg"
  BEFORE INSERT OR UPDATE ON "access"."member_roles"
  FOR EACH ROW EXECUTE FUNCTION "access"."assert_member_role"();

CREATE TRIGGER "member_invitations_role_scope_trg"
  BEFORE INSERT OR UPDATE ON "org"."member_invitations"
  FOR EACH ROW EXECUTE FUNCTION "access"."assert_member_role"();
