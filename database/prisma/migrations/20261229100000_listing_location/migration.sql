-- A listing can carry its own map pin when it is not at the branch address.

-- AlterTable
ALTER TABLE "market"."business_listings" ADD COLUMN     "location_id" UUID;

-- CreateIndex
CREATE UNIQUE INDEX "business_listings_location_id_key" ON "market"."business_listings"("location_id");

-- AddForeignKey
ALTER TABLE "market"."business_listings" ADD CONSTRAINT "business_listings_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "geo"."locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

