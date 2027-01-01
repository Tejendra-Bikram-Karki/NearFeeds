-- CreateTable
CREATE TABLE "jobs"."imported_jobs" (
    "listing_id" UUID NOT NULL,
    "source" VARCHAR(60) NOT NULL,
    "source_name" VARCHAR(80) NOT NULL,
    "external_id" VARCHAR(300) NOT NULL,
    "company_name" VARCHAR(150) NOT NULL,
    "apply_url" VARCHAR(1000) NOT NULL,
    "last_seen_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "imported_jobs_pkey" PRIMARY KEY ("listing_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "imported_jobs_source_external_id_key" ON "jobs"."imported_jobs"("source", "external_id");

-- AddForeignKey
ALTER TABLE "jobs"."imported_jobs" ADD CONSTRAINT "imported_jobs_listing_id_fkey" FOREIGN KEY ("listing_id") REFERENCES "market"."listings"("id") ON DELETE CASCADE ON UPDATE CASCADE;
