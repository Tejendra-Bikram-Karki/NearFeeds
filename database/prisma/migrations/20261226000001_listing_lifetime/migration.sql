-- Places and tours may stay up for up to a year (jobs stay capped at 90 days by validation).
ALTER TABLE "market"."listings" DROP CONSTRAINT "listings_lifetime_chk";
ALTER TABLE "market"."listings"
  ADD CONSTRAINT "listings_lifetime_chk" CHECK ("lifetime_days" BETWEEN 7 AND 365);
