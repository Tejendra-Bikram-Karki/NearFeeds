-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "social";

-- CreateEnum
CREATE TYPE "social"."PostKind" AS ENUM ('update', 'hiring', 'seeking', 'question');

-- CreateEnum
CREATE TYPE "social"."PostStatus" AS ENUM ('published', 'removed');

-- CreateEnum
CREATE TYPE "social"."ReactionType" AS ENUM ('like', 'celebrate', 'support', 'insightful');

-- CreateTable
CREATE TABLE "social"."posts" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "author_user_id" UUID NOT NULL,
    "kind" "social"."PostKind" NOT NULL,
    "body" VARCHAR(3000) NOT NULL,
    "locality_id" UUID NOT NULL,
    "status" "social"."PostStatus" NOT NULL DEFAULT 'published',
    "removed_reason" VARCHAR(500),
    "reaction_count" INTEGER NOT NULL DEFAULT 0,
    "comment_count" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "posts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."post_reactions" (
    "post_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "social"."ReactionType" NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_reactions_pkey" PRIMARY KEY ("post_id","user_id")
);

-- CreateTable
CREATE TABLE "social"."post_comments" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "post_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "post_comments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "social"."post_reports" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "post_id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(3),

    CONSTRAINT "post_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "posts_published_idx" ON "social"."posts"("id" DESC) WHERE (status = 'published');

-- CreateIndex
CREATE INDEX "posts_author_user_id_id_idx" ON "social"."posts"("author_user_id", "id" DESC);

-- CreateIndex
CREATE INDEX "posts_locality_id_idx" ON "social"."posts"("locality_id");

-- CreateIndex
CREATE INDEX "post_reactions_user_id_idx" ON "social"."post_reactions"("user_id");

-- CreateIndex
CREATE INDEX "post_comments_post_id_id_idx" ON "social"."post_comments"("post_id", "id");

-- CreateIndex
CREATE INDEX "post_comments_author_user_id_idx" ON "social"."post_comments"("author_user_id");

-- CreateIndex
CREATE INDEX "post_reports_open_idx" ON "social"."post_reports"("created_at") WHERE (resolved_at IS NULL);

-- CreateIndex
CREATE UNIQUE INDEX "post_reports_post_id_reporter_user_id_key" ON "social"."post_reports"("post_id", "reporter_user_id");

-- AddForeignKey
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_locality_id_fkey" FOREIGN KEY ("locality_id") REFERENCES "geo"."localities"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_reactions" ADD CONSTRAINT "post_reactions_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "social"."posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_reactions" ADD CONSTRAINT "post_reactions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_comments" ADD CONSTRAINT "post_comments_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "social"."posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_comments" ADD CONSTRAINT "post_comments_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_reports" ADD CONSTRAINT "post_reports_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "social"."posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_reports" ADD CONSTRAINT "post_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Hand-written: keep posts and comments non-empty and counts sane.
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_body_chk" CHECK (length(btrim(body)) > 0);
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_counts_chk" CHECK (reaction_count >= 0 AND comment_count >= 0);
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_removed_chk" CHECK ((status = 'removed') = (removed_reason IS NOT NULL));
ALTER TABLE "social"."post_comments" ADD CONSTRAINT "post_comments_body_chk" CHECK (length(btrim(body)) > 0);
