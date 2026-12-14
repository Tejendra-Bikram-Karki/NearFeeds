-- CreateEnum
CREATE TYPE "recruit"."InterviewMode" AS ENUM ('in_person', 'phone', 'video');

-- CreateEnum
CREATE TYPE "recruit"."InterviewStatus" AS ENUM ('scheduled', 'completed', 'cancelled');

-- AlterEnum (hand-written: keep existing rows; "reviewing" becomes "screening")
ALTER TYPE "recruit"."ApplicationStatus" RENAME VALUE 'reviewing' TO 'screening';
ALTER TYPE "recruit"."ApplicationStatus" ADD VALUE 'interview_scheduled' AFTER 'shortlisted';
ALTER TYPE "recruit"."ApplicationStatus" ADD VALUE 'interviewed' AFTER 'interview_scheduled';
ALTER TYPE "recruit"."ApplicationStatus" ADD VALUE 'on_hold' AFTER 'interviewed';
ALTER TYPE "recruit"."ApplicationStatus" ADD VALUE 'declined' AFTER 'hired';

-- AlterTable
ALTER TABLE "recruit"."application_events" ADD COLUMN     "metadata" JSONB,
ADD COLUMN     "note" VARCHAR(2000);

-- AlterTable
ALTER TABLE "recruit"."applications" ADD COLUMN     "assignee_member_id" UUID;

-- CreateTable
CREATE TABLE "recruit"."interviews" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "application_id" UUID NOT NULL,
    "scheduled_at" TIMESTAMPTZ(3) NOT NULL,
    "duration_minutes" SMALLINT NOT NULL DEFAULT 30,
    "mode" "recruit"."InterviewMode" NOT NULL,
    "location" VARCHAR(300),
    "message_to_candidate" VARCHAR(2000),
    "interviewer_member_id" UUID,
    "status" "recruit"."InterviewStatus" NOT NULL DEFAULT 'scheduled',
    "recommendation" VARCHAR(20),
    "feedback" VARCHAR(2000),
    "completed_at" TIMESTAMPTZ(3),
    "cancelled_at" TIMESTAMPTZ(3),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "interviews_application_id_scheduled_at_idx" ON "recruit"."interviews"("application_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "interviews_interviewer_member_id_scheduled_at_idx" ON "recruit"."interviews"("interviewer_member_id", "scheduled_at");

-- CreateIndex
CREATE INDEX "applications_assignee_member_id_idx" ON "recruit"."applications"("assignee_member_id");

-- AddForeignKey
ALTER TABLE "recruit"."applications" ADD CONSTRAINT "applications_assignee_member_id_fkey" FOREIGN KEY ("assignee_member_id") REFERENCES "org"."organization_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."interviews" ADD CONSTRAINT "interviews_organization_id_application_id_fkey" FOREIGN KEY ("organization_id", "application_id") REFERENCES "recruit"."applications"("organization_id", "id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."interviews" ADD CONSTRAINT "interviews_interviewer_member_id_fkey" FOREIGN KEY ("interviewer_member_id") REFERENCES "org"."organization_members"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "recruit"."interviews" ADD CONSTRAINT "interviews_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "identity"."users"("id") ON DELETE SET NULL ON UPDATE CASCADE;



-- ---------------------------------------------------------------------------
-- Hand-written: constraints Prisma cannot express
-- ---------------------------------------------------------------------------

ALTER TABLE "recruit"."interviews"
  ADD CONSTRAINT "interviews_recommendation_chk" CHECK ("recommendation" IS NULL OR "recommendation" IN ('strong_yes', 'yes', 'no', 'strong_no')),
  ADD CONSTRAINT "interviews_duration_chk" CHECK ("duration_minutes" BETWEEN 10 AND 480),
  ADD CONSTRAINT "interviews_completed_chk" CHECK (("status" = 'completed') = ("completed_at" IS NOT NULL)),
  ADD CONSTRAINT "interviews_cancelled_chk" CHECK (("status" = 'cancelled') = ("cancelled_at" IS NOT NULL));

-- At most one upcoming interview per application.
CREATE UNIQUE INDEX "interviews_one_scheduled_key" ON "recruit"."interviews"("application_id") WHERE "status" = 'scheduled';

