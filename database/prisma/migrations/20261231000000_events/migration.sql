-- Events on Explore: anyone can host a hackathon, meetup, match, gig or
-- consultation. Unverified organizers wait for a review; hosting can carry a
-- fee (event_hosting). People answer Joining, Interested or Not interested,
-- and the details they give the organizer are kept on their answer.

-- CreateEnum
CREATE TYPE "market"."EventStatus" AS ENUM ('draft', 'awaiting_payment', 'pending_review', 'published', 'rejected', 'cancelled', 'removed');

-- CreateEnum
CREATE TYPE "market"."EventResponse" AS ENUM ('going', 'interested', 'not_interested');

-- CreateEnum
CREATE TYPE "market"."EventOrganizerStatus" AS ENUM ('verified', 'revoked');

-- AlterEnum
ALTER TYPE "billing"."ProductKind" ADD VALUE 'event_hosting';

-- AlterEnum
ALTER TYPE "talent"."DocumentKind" ADD VALUE 'event_poster';

-- CreateTable
CREATE TABLE "market"."events" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "host_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "type" VARCHAR(30) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "description" TEXT NOT NULL,
    "audience" VARCHAR(500),
    "team" JSONB NOT NULL DEFAULT '[]',
    "venue_name" VARCHAR(150) NOT NULL,
    "address_line" VARCHAR(250),
    "area_label" VARCHAR(150) NOT NULL,
    "country_code" CHAR(2),
    "lat" DOUBLE PRECISION NOT NULL,
    "lng" DOUBLE PRECISION NOT NULL,
    "point" geography(Point, 4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("lng", "lat"), 4326)::geography) STORED,
    "starts_at" TIMESTAMPTZ(3) NOT NULL,
    "ends_at" TIMESTAMPTZ(3) NOT NULL,
    "timezone" VARCHAR(64) NOT NULL DEFAULT 'Asia/Kathmandu',
    "entry_fee_minor" INTEGER NOT NULL DEFAULT 0,
    "currency" CHAR(3) NOT NULL DEFAULT 'NPR',
    "fee_note" VARCHAR(200),
    "capacity" INTEGER,
    "facilities" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "rules" TEXT,
    "contact_phone" VARCHAR(20),
    "contact_email" VARCHAR(200),
    "poster_document_id" UUID,
    "form_fields" JSONB NOT NULL DEFAULT '[]',
    "registration_open" BOOLEAN NOT NULL DEFAULT true,
    "status" "market"."EventStatus" NOT NULL DEFAULT 'draft',
    "status_reason" VARCHAR(500),
    "paid_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "published_at" TIMESTAMPTZ(3),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "going_count" INTEGER NOT NULL DEFAULT 0,
    "interested_count" INTEGER NOT NULL DEFAULT 0,
    "not_interested_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market"."event_attendees" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "event_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "response" "market"."EventResponse" NOT NULL,
    "full_name" VARCHAR(150),
    "phone" VARCHAR(20),
    "email" VARCHAR(200),
    "answers" JSONB NOT NULL DEFAULT '{}',
    "checked_in_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_attendees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "market"."event_organizers" (
    "user_id" UUID NOT NULL,
    "status" "market"."EventOrganizerStatus" NOT NULL DEFAULT 'verified',
    "note" VARCHAR(500),
    "decided_by_id" UUID,
    "decided_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "event_organizers_pkey" PRIMARY KEY ("user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "events_poster_document_id_key" ON "market"."events"("poster_document_id");

-- CreateIndex
CREATE INDEX "events_status_starts_at_idx" ON "market"."events"("status", "starts_at");

-- CreateIndex
CREATE INDEX "events_host_user_id_created_at_idx" ON "market"."events"("host_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "events_organization_id_idx" ON "market"."events"("organization_id");

-- CreateIndex
CREATE INDEX "event_attendees_event_id_response_created_at_idx" ON "market"."event_attendees"("event_id", "response", "created_at");

-- CreateIndex
CREATE INDEX "event_attendees_user_id_created_at_idx" ON "market"."event_attendees"("user_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "event_attendees_event_id_user_id_key" ON "market"."event_attendees"("event_id", "user_id");

-- AddForeignKey
ALTER TABLE "market"."events" ADD CONSTRAINT "events_host_user_id_fkey" FOREIGN KEY ("host_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."events" ADD CONSTRAINT "events_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."events" ADD CONSTRAINT "events_poster_document_id_fkey" FOREIGN KEY ("poster_document_id") REFERENCES "talent"."documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."event_attendees" ADD CONSTRAINT "event_attendees_event_id_fkey" FOREIGN KEY ("event_id") REFERENCES "market"."events"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."event_attendees" ADD CONSTRAINT "event_attendees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."event_organizers" ADD CONSTRAINT "event_organizers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- CreateIndex
CREATE INDEX "events_point_gist" ON "market"."events" USING GIST ("point");

-- Sensible values only.
ALTER TABLE "market"."events" ADD CONSTRAINT "events_dates" CHECK ("ends_at" >= "starts_at");
ALTER TABLE "market"."events" ADD CONSTRAINT "events_numbers" CHECK (
  "entry_fee_minor" >= 0 AND ("capacity" IS NULL OR "capacity" >= 1)
  AND "going_count" >= 0 AND "interested_count" >= 0 AND "not_interested_count" >= 0);
ALTER TABLE "market"."events" ADD CONSTRAINT "events_coordinates" CHECK (
  "lat" BETWEEN -90 AND 90 AND "lng" BETWEEN -180 AND 180);

-- The Events sector gets its own pages (it was a placeholder business sector).
INSERT INTO "market"."sectors" ("slug", "name", "description", "icon", "is_active", "sort_order", "config")
VALUES ('events', 'Events',
        'Hackathons, meetups, matches, gigs and classes near you. Host your own or join one.',
        'calendar', false, 90, '{"kind": "event"}')
ON CONFLICT ("slug") DO UPDATE SET
  "config" = "market"."sectors"."config" || '{"kind": "event"}'::jsonb,
  "description" = EXCLUDED."description";
