-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "recruit";

-- CreateEnum
CREATE TYPE "recruit"."ApplicationStatus" AS ENUM ('submitted', 'reviewing', 'shortlisted', 'rejected', 'hired', 'withdrawn');

-- CreateTable
CREATE TABLE "recruit"."applications" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "candidate_profile_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "status" "recruit"."ApplicationStatus" NOT NULL DEFAULT 'submitted',
    "cover_note" VARCHAR(2000),
    "profile_snapshot" JSONB NOT NULL,
    "resume_document_id" UUID,
    "match_score" SMALLINT,
    "match_algorithm_version" VARCHAR(20),
    "submitted_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "withdrawn_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "applications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "recruit"."application_events" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "from_status" "recruit"."ApplicationStatus",
    "to_status" "recruit"."ApplicationStatus",
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "application_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "applications_user_id_submitted_at_idx" ON "recruit"."applications"("user_id", "submitted_at" DESC);

-- CreateIndex
CREATE INDEX "applications_organization_id_listing_id_status_idx" ON "recruit"."applications"("organization_id", "listing_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "applications_listing_id_user_id_key" ON "recruit"."applications"("listing_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "applications_organization_id_id_key" ON "recruit"."applications"("organization_id", "id");

-- CreateIndex
CREATE INDEX "application_events_application_id_created_at_idx" ON "recruit"."application_events"("application_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "listings_organization_id_id_key" ON "market"."listings"("organization_id", "id");

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_organization_id_listing_id_fkey" FOREIGN KEY ("organization_id", "listing_id") REFERENCES "market"."listings"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_candidate_profile_id_fkey" FOREIGN KEY ("candidate_profile_id") REFERENCES "talent"."candidate_profiles"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_resume_document_id_fkey" FOREIGN KEY ("resume_document_id") REFERENCES "talent"."documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."application_events" ADD CONSTRAINT "application_events_organization_id_application_id_fkey" FOREIGN KEY ("organization_id", "application_id") REFERENCES "recruit"."applications"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."application_events" ADD CONSTRAINT "application_events_actor_user_id_fkey" FOREIGN KEY ("actor_user_id") REFERENCES "identity"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written: constraints and triggers Prisma cannot express
-- ---------------------------------------------------------------------------

ALTER TABLE "recruit"."applications"
  ADD CONSTRAINT "applications_withdrawn_chk" CHECK (("status" = 'withdrawn') = ("withdrawn_at" IS NOT NULL)),
  ADD CONSTRAINT "applications_match_score_chk" CHECK ("match_score" IS NULL OR "match_score" BETWEEN 0 AND 100);

-- Application history is append-only. Changes made by a foreign-key cascade (deleting
-- the organization or application, or SET NULL when a user is removed) run one trigger
-- level deeper and are allowed; direct UPDATE and DELETE are refused.
CREATE FUNCTION "recruit"."reject_direct_modification"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF pg_trigger_depth() > 1 THEN
    RETURN CASE WHEN TG_OP = 'DELETE' THEN OLD ELSE NEW END;
  END IF;
  RAISE EXCEPTION '% on %.% is not allowed: the table is append-only', TG_OP, TG_TABLE_SCHEMA, TG_TABLE_NAME
    USING ERRCODE = 'insufficient_privilege';
END;
$$;

CREATE TRIGGER "application_events_append_only_trg"
  BEFORE UPDATE OR DELETE ON "recruit"."application_events"
  FOR EACH ROW EXECUTE FUNCTION "recruit"."reject_direct_modification"();
