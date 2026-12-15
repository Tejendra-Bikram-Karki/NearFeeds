-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "talent"."DocumentKind" ADD VALUE 'avatar';
ALTER TYPE "talent"."DocumentKind" ADD VALUE 'cover';

-- AlterTable
ALTER TABLE "identity"."users" ADD COLUMN     "avatar_document_id" UUID,
ADD COLUMN     "cover_document_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "users_avatar_document_id_key" ON "identity"."users"("avatar_document_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_cover_document_id_key" ON "identity"."users"("cover_document_id");

-- AddForeignKey
ALTER TABLE "identity"."users" ADD CONSTRAINT "users_avatar_document_id_fkey" FOREIGN KEY ("avatar_document_id") REFERENCES "talent"."documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "identity"."users" ADD CONSTRAINT "users_cover_document_id_fkey" FOREIGN KEY ("cover_document_id") REFERENCES "talent"."documents"("id") ON DELETE SET NULL ON UPDATE CASCADE;

