-- CreateTable
CREATE TABLE "market"."saved_listings" (
    "user_id" UUID NOT NULL,
    "listing_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saved_listings_pkey" PRIMARY KEY ("user_id","listing_id")
);

-- CreateIndex
CREATE INDEX "saved_listings_user_id_created_at_idx" ON "market"."saved_listings"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "saved_listings_listing_id_idx" ON "market"."saved_listings"("listing_id");

-- AddForeignKey
ALTER TABLE "market"."saved_listings" ADD CONSTRAINT "saved_listings_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "market"."saved_listings" ADD CONSTRAINT "saved_listings_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;

