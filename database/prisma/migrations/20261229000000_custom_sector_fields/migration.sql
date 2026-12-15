-- Admin-defined extra fields per sector: definitions live in sectors.config.fields,
-- each business listing keeps its values here, by field key.
ALTER TABLE "market"."business_listings" ADD COLUMN "custom_fields" JSONB NOT NULL DEFAULT '{}';
