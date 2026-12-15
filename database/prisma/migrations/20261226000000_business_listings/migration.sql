-- CreateEnum
CREATE TYPE "market"."BusinessKind" AS ENUM ('place', 'offer', 'tour');

-- AlterEnum
ALTER TYPE "talent"."DocumentKind" ADD VALUE 'listing_image';

-- CreateTable
CREATE TABLE "market"."business_listings" (
    "listing_id" UUID NOT NULL,
    "kind" "market"."BusinessKind" NOT NULL,
    "price_min" INTEGER,
    "price_max" INTEGER,
    "price_unit" VARCHAR(30),
    "discount_percent" SMALLINT,
    "offer_code" VARCHAR(30),
    "starts_at" TIMESTAMPTZ(3),
    "ends_at" TIMESTAMPTZ(3),
    "duration_days" SMALLINT,
    "phone" VARCHAR(16),
    "website" VARCHAR(300),
    "opening_hours" VARCHAR(200),
    "features" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "image_ids" UUID[] DEFAULT ARRAY[]::UUID[],
    "source" VARCHAR(20) NOT NULL DEFAULT 'vendor',
    "external_id" VARCHAR(200),

    CONSTRAINT "business_listings_pkey" PRIMARY KEY ("listing_id")
);

-- CreateIndex
CREATE INDEX "business_listings_kind_idx" ON "market"."business_listings"("kind");

-- CreateIndex
CREATE UNIQUE INDEX "business_listings_source_external_id_key" ON "market"."business_listings"("source", "external_id");

-- AddForeignKey
ALTER TABLE "market"."business_listings" ADD CONSTRAINT "business_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- CreateIndex
CREATE INDEX "business_listings_image_ids_idx" ON "market"."business_listings" USING GIN ("image_ids");
