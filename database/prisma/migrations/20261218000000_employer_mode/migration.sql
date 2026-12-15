-- AlterTable
ALTER TABLE "identity"."users" ADD COLUMN     "employer_mode" BOOLEAN NOT NULL DEFAULT false;


-- Hand-written: people who already belong to an organization keep seeing the Employer area.
UPDATE "identity"."users" u SET employer_mode = true
WHERE EXISTS (SELECT 1 FROM "org"."organization_members" m WHERE m.user_id = u.id AND m.status = 'active');
