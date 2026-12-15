-- AlterTable
ALTER TABLE "recruit"."applications" ADD COLUMN     "ai_review" JSONB,
ADD COLUMN     "ai_reviewed_at" TIMESTAMPTZ(3),
ADD COLUMN     "ai_score" SMALLINT;

