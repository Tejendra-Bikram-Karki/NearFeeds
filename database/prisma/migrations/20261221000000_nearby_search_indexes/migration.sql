-- CreateIndex
CREATE INDEX "listings_published_branch_idx" ON "market"."listings"("branch_id") WHERE (status = 'published');

-- CreateIndex
CREATE INDEX "branches_active_location_idx" ON "org"."branches"("location_id") WHERE (is_active);

-- CreateIndex
CREATE INDEX "candidate_profiles_discoverable_location_idx" ON "talent"."candidate_profiles"("location_id") WHERE (visibility <> 'private' AND NOT is_paused);
