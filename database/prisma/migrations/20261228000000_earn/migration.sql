-- Earn: short vertical videos with likes, comments, reposts and shares;
-- organizations run sponsored reels that an admin approves; members collect
-- in-app points (no cash value) for watching sponsored reels to the end.

-- CreateEnum
CREATE TYPE "social"."ReelStatus" AS ENUM ('published', 'hidden', 'removed');

-- CreateEnum
CREATE TYPE "social"."AdCampaignStatus" AS ENUM ('pending', 'active', 'paused', 'rejected', 'ended');

-- CreateEnum
CREATE TYPE "social"."ReelReportStatus" AS ENUM ('open', 'actioned', 'dismissed');

-- CreateEnum
CREATE TYPE "social"."PointsReason" AS ENUM ('ad_view', 'admin_adjust');

-- AlterEnum
ALTER TYPE "talent"."DocumentKind" ADD VALUE 'reel_video';

-- CreateTable
CREATE TABLE "social"."reels" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "author_user_id" UUID NOT NULL,
    "organization_id" UUID,
    "video_document_id" UUID NOT NULL,
    "caption" VARCHAR(500),
    "status" "social"."ReelStatus" NOT NULL DEFAULT 'published',
    "like_count" INTEGER NOT NULL DEFAULT 0,
    "comment_count" INTEGER NOT NULL DEFAULT 0,
    "repost_count" INTEGER NOT NULL DEFAULT 0,
    "share_count" INTEGER NOT NULL DEFAULT 0,
    "view_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reels_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."reel_likes" (
    "reel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_likes_pkey" PRIMARY KEY ("reel_id","user_id")
);

-- CreateTable
CREATE TABLE "social"."reel_comments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "body" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deleted_at" TIMESTAMPTZ(3),

    CONSTRAINT "reel_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."reel_reposts" (
    "reel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_reposts_pkey" PRIMARY KEY ("reel_id","user_id")
);

-- CreateTable
CREATE TABLE "social"."reel_views" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reel_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "started_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(3),
    "watched_ms" INTEGER,

    CONSTRAINT "reel_views_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."reel_reports" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reel_id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "reason" VARCHAR(40) NOT NULL,
    "details" VARCHAR(1000),
    "status" "social"."ReelReportStatus" NOT NULL DEFAULT 'open',
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reel_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."ad_campaigns" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "reel_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "created_by_id" UUID NOT NULL,
    "link_url" VARCHAR(500),
    "link_label" VARCHAR(40),
    "reward_points" INTEGER NOT NULL,
    "max_views" INTEGER NOT NULL,
    "paid_views" INTEGER NOT NULL DEFAULT 0,
    "status" "social"."AdCampaignStatus" NOT NULL DEFAULT 'pending',
    "review_note" VARCHAR(500),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ad_campaigns_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."points_entries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "delta" INTEGER NOT NULL,
    "reason" "social"."PointsReason" NOT NULL,
    "reel_id" UUID,
    "campaign_id" UUID,
    "note" VARCHAR(300),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "points_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "reels_video_document_id_key" ON "social"."reels"("video_document_id");

-- CreateIndex
CREATE INDEX "reels_status_created_at_idx" ON "social"."reels"("status", "created_at");

-- CreateIndex
CREATE INDEX "reels_author_user_id_created_at_idx" ON "social"."reels"("author_user_id", "created_at");

-- CreateIndex
CREATE INDEX "reel_comments_reel_id_created_at_idx" ON "social"."reel_comments"("reel_id", "created_at");

-- CreateIndex
CREATE INDEX "reel_reposts_user_id_created_at_idx" ON "social"."reel_reposts"("user_id", "created_at");

-- CreateIndex
CREATE INDEX "reel_views_user_id_started_at_idx" ON "social"."reel_views"("user_id", "started_at");

-- CreateIndex
CREATE INDEX "reel_reports_status_created_at_idx" ON "social"."reel_reports"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "reel_reports_reel_id_reporter_user_id_key" ON "social"."reel_reports"("reel_id", "reporter_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "ad_campaigns_reel_id_key" ON "social"."ad_campaigns"("reel_id");

-- CreateIndex
CREATE INDEX "ad_campaigns_status_created_at_idx" ON "social"."ad_campaigns"("status", "created_at");

-- CreateIndex
CREATE INDEX "ad_campaigns_organization_id_created_at_idx" ON "social"."ad_campaigns"("organization_id", "created_at");

-- CreateIndex
CREATE INDEX "points_entries_user_id_created_at_idx" ON "social"."points_entries"("user_id", "created_at");

-- AddForeignKey
ALTER TABLE "social"."reels" ADD CONSTRAINT "reels_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reels" ADD CONSTRAINT "reels_video_document_id_fkey" FOREIGN KEY ("video_document_id") REFERENCES "talent"."documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_likes" ADD CONSTRAINT "reel_likes_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_likes" ADD CONSTRAINT "reel_likes_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_comments" ADD CONSTRAINT "reel_comments_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_comments" ADD CONSTRAINT "reel_comments_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_reposts" ADD CONSTRAINT "reel_reposts_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_reposts" ADD CONSTRAINT "reel_reposts_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_views" ADD CONSTRAINT "reel_views_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_views" ADD CONSTRAINT "reel_views_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_reports" ADD CONSTRAINT "reel_reports_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."reel_reports" ADD CONSTRAINT "reel_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."ad_campaigns" ADD CONSTRAINT "ad_campaigns_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."ad_campaigns" ADD CONSTRAINT "ad_campaigns_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."points_entries" ADD CONSTRAINT "points_entries_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."points_entries" ADD CONSTRAINT "points_entries_reel_id_fkey" FOREIGN KEY ("reel_id") REFERENCES "social"."reels"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."points_entries" ADD CONSTRAINT "points_entries_campaign_id_fkey" FOREIGN KEY ("campaign_id") REFERENCES "social"."ad_campaigns"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- One sponsored reward per member per campaign, enforced by the database.
CREATE UNIQUE INDEX "points_entries_one_ad_reward" ON "social"."points_entries"("user_id", "campaign_id")
  WHERE "reason" = 'ad_view';

-- Counters never go negative.
ALTER TABLE "social"."reels" ADD CONSTRAINT "reels_counts_non_negative"
  CHECK ("like_count" >= 0 AND "comment_count" >= 0 AND "repost_count" >= 0 AND "share_count" >= 0 AND "view_count" >= 0);
ALTER TABLE "social"."ad_campaigns" ADD CONSTRAINT "ad_campaigns_budget"
  CHECK ("reward_points" BETWEEN 1 AND 50 AND "max_views" >= 1 AND "paid_views" BETWEEN 0 AND "max_views");

-- The Earn sector, off until an admin switches it on.
INSERT INTO "market"."sectors" ("slug", "name", "description", "icon", "is_active", "sort_order", "config")
VALUES ('earn', 'Earn',
        'Watch short videos, like, comment and share, and collect points for sponsored reels.',
        'play', false, 150, '{"kind": "media"}')
ON CONFLICT ("slug") DO NOTHING;
