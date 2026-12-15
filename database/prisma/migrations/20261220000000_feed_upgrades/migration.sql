-- AlterEnum
ALTER TYPE "talent"."DocumentKind" ADD VALUE 'post_image';

-- AlterTable
ALTER TABLE "social"."posts" ADD COLUMN     "repost_count" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN     "repost_of_id" UUID;

-- CreateTable
CREATE TABLE "social"."post_images" (
    "post_id" UUID NOT NULL,
    "position" SMALLINT NOT NULL,
    "document_id" UUID NOT NULL,

    CONSTRAINT "post_images_pkey" PRIMARY KEY ("post_id","position")
);

-- CreateIndex
CREATE UNIQUE INDEX "post_images_document_id_key" ON "social"."post_images"("document_id");

-- CreateIndex
CREATE INDEX "users_full_name_trgm_idx" ON "identity"."users" USING GIN ("full_name" gin_trgm_ops);

-- CreateIndex
CREATE INDEX "posts_repost_of_id_idx" ON "social"."posts"("repost_of_id");

-- AddForeignKey
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_repost_of_id_fkey" FOREIGN KEY ("repost_of_id") REFERENCES "social"."posts"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_images" ADD CONSTRAINT "post_images_post_id_fkey" FOREIGN KEY ("post_id") REFERENCES "social"."posts"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "social"."post_images" ADD CONSTRAINT "post_images_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "talent"."documents"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Up to 4 photos per post.
ALTER TABLE "social"."post_images" ADD CONSTRAINT "post_images_position_chk" CHECK ("position" BETWEEN 0 AND 3);

-- A post cannot share itself.
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_repost_not_self_chk" CHECK ("repost_of_id" IS NULL OR "repost_of_id" <> "id");

-- Shares and photo posts may have no text; the API requires text, a photo or a share.
ALTER TABLE "social"."posts" DROP CONSTRAINT "posts_body_chk";
ALTER TABLE "social"."posts" ADD CONSTRAINT "posts_body_chk" CHECK (body = '' OR length(btrim(body)) > 0);
