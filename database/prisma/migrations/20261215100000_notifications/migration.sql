-- CreateEnum
CREATE TYPE "ops"."NotificationEmailStatus" AS ENUM ('pending', 'sent', 'failed', 'skipped');

-- CreateTable
CREATE TABLE "ops"."notifications" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "user_id" UUID NOT NULL,
    "type" VARCHAR(50) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(1000) NOT NULL,
    "link" VARCHAR(300),
    "read_at" TIMESTAMPTZ(3),
    "email_status" "ops"."NotificationEmailStatus" NOT NULL DEFAULT 'skipped',
    "email_attempts" SMALLINT NOT NULL DEFAULT 0,
    "email_next_attempt_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "emailed_at" TIMESTAMPTZ(3),
    "email_error" VARCHAR(500),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "ops"."notifications"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "notifications_unread_idx" ON "ops"."notifications"("user_id") WHERE (read_at IS NULL);

-- CreateIndex
CREATE INDEX "notifications_email_pending_idx" ON "ops"."notifications"("email_next_attempt_at") WHERE (email_status = 'pending');

-- AddForeignKey
ALTER TABLE "ops"."notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "identity"."users"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- ---------------------------------------------------------------------------
-- Hand-written: constraints Prisma cannot express
-- ---------------------------------------------------------------------------

ALTER TABLE "ops"."notifications"
  ADD CONSTRAINT "notifications_emailed_chk" CHECK (("email_status" = 'sent') = ("emailed_at" IS NOT NULL)),
  ADD CONSTRAINT "notifications_link_chk" CHECK ("link" IS NULL OR "link" LIKE '/%');
