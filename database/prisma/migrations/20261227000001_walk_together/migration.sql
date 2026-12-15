-- Walk Together: adults opt in to be found by people nearby who want to walk.
-- Only a ~1 km grid cell is stored (area_point), never an exact position.
-- Chat opens only once an invite is accepted. Reports go to moderators.

-- CreateEnum
CREATE TYPE "social"."WalkProfileStatus" AS ENUM ('active', 'paused', 'suspended');
-- CreateEnum
CREATE TYPE "social"."WalkInviteStatus" AS ENUM ('pending', 'accepted', 'declined', 'cancelled');
-- CreateEnum
CREATE TYPE "social"."WalkReportStatus" AS ENUM ('open', 'actioned', 'dismissed');
-- CreateTable
CREATE TABLE "social"."walk_profiles" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "birth_date" DATE NOT NULL,
    "bio" VARCHAR(300),
    "paces" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "times" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "purposes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "area_point" geography(Point, 4326) NOT NULL,
    "area_label" VARCHAR(150) NOT NULL,
    "country_code" CHAR(2),
    "status" "social"."WalkProfileStatus" NOT NULL DEFAULT 'active',
    "status_reason" VARCHAR(300),
    "safety_ack_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "walk_profiles_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "social"."walk_invites" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "from_user_id" UUID NOT NULL,
    "to_user_id" UUID NOT NULL,
    "message" VARCHAR(200),
    "status" "social"."WalkInviteStatus" NOT NULL DEFAULT 'pending',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "responded_at" TIMESTAMPTZ(3),
    CONSTRAINT "walk_invites_pkey" PRIMARY KEY ("id")
);
-- CreateTable
CREATE TABLE "social"."walk_reports" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reporter_user_id" UUID NOT NULL,
    "reported_user_id" UUID NOT NULL,
    "reason" VARCHAR(40) NOT NULL,
    "details" VARCHAR(1000),
    "status" "social"."WalkReportStatus" NOT NULL DEFAULT 'open',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "walk_reports_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE UNIQUE INDEX "walk_profiles_user_id_key" ON "social"."walk_profiles"("user_id");
-- CreateIndex
CREATE INDEX "walk_profiles_area_gist" ON "social"."walk_profiles" USING GIST ("area_point");
-- CreateIndex
CREATE INDEX "walk_invites_to_user_id_status_idx" ON "social"."walk_invites"("to_user_id", "status");
-- CreateIndex
CREATE UNIQUE INDEX "walk_invites_one_pending" ON "social"."walk_invites"("from_user_id", "to_user_id") WHERE (status = 'pending');
-- CreateIndex
CREATE INDEX "walk_reports_status_created_at_idx" ON "social"."walk_reports"("status", "created_at");
-- CreateIndex
CREATE UNIQUE INDEX "walk_reports_reporter_user_id_reported_user_id_key" ON "social"."walk_reports"("reporter_user_id", "reported_user_id");
-- AddForeignKey
ALTER TABLE "social"."walk_profiles" ADD CONSTRAINT "walk_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "social"."walk_invites" ADD CONSTRAINT "walk_invites_from_user_id_fkey" FOREIGN KEY ("from_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "social"."walk_invites" ADD CONSTRAINT "walk_invites_to_user_id_fkey" FOREIGN KEY ("to_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "social"."walk_reports" ADD CONSTRAINT "walk_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
-- AddForeignKey
ALTER TABLE "social"."walk_reports" ADD CONSTRAINT "walk_reports_reported_user_id_fkey" FOREIGN KEY ("reported_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Nobody invites or reports themselves.
ALTER TABLE "social"."walk_invites" ADD CONSTRAINT "walk_invites_not_self" CHECK ("from_user_id" <> "to_user_id");
ALTER TABLE "social"."walk_reports" ADD CONSTRAINT "walk_reports_not_self" CHECK ("reporter_user_id" <> "reported_user_id");

-- The sector itself (off until a platform admin switches it on in Admin > Sectors).
INSERT INTO "market"."sectors" ("slug", "name", "description", "icon", "is_active", "sort_order", "config")
VALUES ('walk', 'Walk Together',
        'Adults find people nearby to walk with. Approximate areas only, and both must say yes before chatting.',
        'footprints', false, 140, '{"kind": "people"}')
ON CONFLICT ("slug") DO NOTHING;
