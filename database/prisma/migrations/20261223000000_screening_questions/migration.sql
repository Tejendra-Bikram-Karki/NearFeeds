-- AlterTable
ALTER TABLE "jobs"."job_postings" ADD COLUMN     "screening_questions" JSONB NOT NULL DEFAULT '[]';

-- AlterTable
ALTER TABLE "recruit"."applications" ADD COLUMN     "screening_answers" JSONB,
ADD COLUMN     "screening_passed" BOOLEAN;

