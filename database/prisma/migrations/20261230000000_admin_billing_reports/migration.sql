-- Admin moderation actions, reports on any content, CMS pages, billing:
-- packages, payment methods, orders, wallets, credits and an append-only ledger.
-- Charging stays off until a Super Admin turns it on (SRS 23, 56).

-- CreateSchema
CREATE SCHEMA IF NOT EXISTS "billing";

-- CreateEnum
CREATE TYPE "market"."PromotionTier" AS ENUM ('featured', 'premium');

-- CreateEnum
CREATE TYPE "ops"."ContentReportStatus" AS ENUM ('open', 'accepted', 'rejected');

-- CreateEnum
CREATE TYPE "billing"."ProductKind" AS ENUM ('job_post', 'premium_job', 'listing_post', 'featured_listing', 'org_verification', 'sponsored_ad', 'wallet_topup');

-- CreateEnum
CREATE TYPE "billing"."OrderStatus" AS ENUM ('pending', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'refunded');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "market"."ListingStatus" ADD VALUE 'awaiting_payment';
ALTER TYPE "market"."ListingStatus" ADD VALUE 'removed';

-- AlterTable
ALTER TABLE "jobs"."job_postings" ADD COLUMN     "custom_fields" JSONB NOT NULL DEFAULT '{}';

-- AlterTable
ALTER TABLE "market"."listings" ADD COLUMN     "paid_at" TIMESTAMPTZ(3),
ADD COLUMN     "promoted_until" TIMESTAMPTZ(3),
ADD COLUMN     "promotion_tier" "market"."PromotionTier",
ADD COLUMN     "removed_from_status" "market"."ListingStatus";

-- CreateTable
CREATE TABLE "ops"."content_reports" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "target_type" VARCHAR(20) NOT NULL,
    "target_id" UUID NOT NULL,
    "owner_org_id" UUID,
    "owner_user_id" UUID,
    "reporter_user_id" UUID,
    "reason" VARCHAR(40) NOT NULL,
    "details" VARCHAR(1000),
    "status" "ops"."ContentReportStatus" NOT NULL DEFAULT 'open',
    "action" VARCHAR(30),
    "criteria" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "decision_note" VARCHAR(1000),
    "reviewed_by_id" UUID,
    "reviewed_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "content_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ops"."cms_pages" (
    "slug" VARCHAR(80) NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "body" VARCHAR(50000) NOT NULL,
    "meta_description" VARCHAR(300),
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "show_in_footer" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "updated_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "cms_pages_pkey" PRIMARY KEY ("slug")
);

-- CreateTable
CREATE TABLE "billing"."packages" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "code" VARCHAR(60) NOT NULL,
    "kind" "billing"."ProductKind" NOT NULL,
    "name" VARCHAR(100) NOT NULL,
    "description" VARCHAR(1000),
    "price_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'NPR',
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "duration_days" INTEGER,
    "ad_views" INTEGER,
    "perks" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "sector_slug" VARCHAR(50),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "highlight" BOOLEAN NOT NULL DEFAULT false,
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "packages_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."payment_gateways" (
    "method" VARCHAR(20) NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT false,
    "mode" VARCHAR(10) NOT NULL DEFAULT 'test',
    "display_name" VARCHAR(60) NOT NULL,
    "instructions" VARCHAR(2000),
    "public_config" JSONB NOT NULL DEFAULT '{}',
    "secrets_enc" TEXT,
    "sort_order" INTEGER NOT NULL DEFAULT 100,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_gateways_pkey" PRIMARY KEY ("method")
);

-- CreateTable
CREATE TABLE "billing"."orders" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "number" BIGSERIAL NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_id" UUID,
    "package_id" UUID,
    "kind" "billing"."ProductKind" NOT NULL,
    "title" VARCHAR(150) NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "subtotal_minor" INTEGER NOT NULL,
    "tax_minor" INTEGER NOT NULL DEFAULT 0,
    "total_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "status" "billing"."OrderStatus" NOT NULL DEFAULT 'pending',
    "method" VARCHAR(20),
    "target_type" VARCHAR(20),
    "target_id" UUID,
    "idempotency_key" VARCHAR(100) NOT NULL,
    "gateway_ref" VARCHAR(200),
    "gateway_data" JSONB NOT NULL DEFAULT '{}',
    "payer_reference" VARCHAR(100),
    "proof_document_id" UUID,
    "note" VARCHAR(500),
    "failure_reason" VARCHAR(500),
    "verified_by_id" UUID,
    "paid_at" TIMESTAMPTZ(3),
    "fulfilled_at" TIMESTAMPTZ(3),
    "refunded_at" TIMESTAMPTZ(3),
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "orders_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."wallets" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'NPR',
    "balance_minor" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."wallet_entries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "wallet_id" UUID NOT NULL,
    "delta_minor" INTEGER NOT NULL,
    "balance_after" INTEGER NOT NULL,
    "reason" VARCHAR(20) NOT NULL,
    "order_id" UUID,
    "note" VARCHAR(300),
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "wallet_entries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."credits" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "organization_id" UUID NOT NULL,
    "kind" "billing"."ProductKind" NOT NULL,
    "remaining" INTEGER NOT NULL,
    "ad_views" INTEGER,
    "order_id" UUID,
    "note" VARCHAR(300),
    "expires_at" TIMESTAMPTZ(3),
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "credits_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "billing"."ledger_entries" (
    "id" UUID NOT NULL DEFAULT uuidv7(),
    "order_id" UUID,
    "debit" VARCHAR(80) NOT NULL,
    "credit" VARCHAR(80) NOT NULL,
    "amount_minor" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL,
    "memo" VARCHAR(200) NOT NULL,
    "created_by_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ledger_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "content_reports_status_created_at_idx" ON "ops"."content_reports"("status", "created_at");

-- CreateIndex
CREATE INDEX "content_reports_target_type_target_id_idx" ON "ops"."content_reports"("target_type", "target_id");

-- CreateIndex
CREATE UNIQUE INDEX "content_reports_target_type_target_id_reporter_user_id_key" ON "ops"."content_reports"("target_type", "target_id", "reporter_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "packages_code_key" ON "billing"."packages"("code");

-- CreateIndex
CREATE INDEX "packages_kind_is_active_idx" ON "billing"."packages"("kind", "is_active");

-- CreateIndex
CREATE UNIQUE INDEX "orders_number_key" ON "billing"."orders"("number");

-- CreateIndex
CREATE UNIQUE INDEX "orders_idempotency_key_key" ON "billing"."orders"("idempotency_key");

-- CreateIndex
CREATE INDEX "orders_organization_id_created_at_idx" ON "billing"."orders"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_user_id_created_at_idx" ON "billing"."orders"("user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "orders_status_created_at_idx" ON "billing"."orders"("status", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "orders_method_gateway_ref_key" ON "billing"."orders"("method", "gateway_ref");

-- CreateIndex
CREATE UNIQUE INDEX "wallets_organization_id_key" ON "billing"."wallets"("organization_id");

-- CreateIndex
CREATE INDEX "wallet_entries_wallet_id_created_at_idx" ON "billing"."wallet_entries"("wallet_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "credits_organization_id_kind_idx" ON "billing"."credits"("organization_id", "kind");

-- CreateIndex
CREATE INDEX "ledger_entries_order_id_idx" ON "billing"."ledger_entries"("order_id");

-- CreateIndex
CREATE INDEX "ledger_entries_created_at_idx" ON "billing"."ledger_entries"("created_at");

-- CreateIndex
CREATE INDEX "listings_promoted_idx" ON "market"."listings"("promoted_until") WHERE (promoted_until IS NOT NULL);

-- AddForeignKey
ALTER TABLE "billing"."orders" ADD CONSTRAINT "orders_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."orders" ADD CONSTRAINT "orders_package_id_fkey" FOREIGN KEY ("package_id") REFERENCES "billing"."packages"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."wallets" ADD CONSTRAINT "wallets_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."wallet_entries" ADD CONSTRAINT "wallet_entries_wallet_id_fkey" FOREIGN KEY ("wallet_id") REFERENCES "billing"."wallets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "billing"."credits" ADD CONSTRAINT "credits_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "org"."organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;


-- Money tables keep their history: entries are never edited or deleted.
CREATE TRIGGER "wallet_entries_append_only_trg"
  BEFORE UPDATE OR DELETE ON "billing"."wallet_entries"
  FOR EACH ROW EXECUTE FUNCTION "ops"."reject_modification"();
CREATE TRIGGER "ledger_entries_append_only_trg"
  BEFORE UPDATE OR DELETE ON "billing"."ledger_entries"
  FOR EACH ROW EXECUTE FUNCTION "ops"."reject_modification"();

ALTER TABLE "billing"."packages"
  ADD CONSTRAINT "packages_price_check" CHECK (price_minor >= 0),
  ADD CONSTRAINT "packages_quantity_check" CHECK (quantity BETWEEN 1 AND 1000);
ALTER TABLE "billing"."orders"
  ADD CONSTRAINT "orders_amounts_check"
  CHECK (subtotal_minor >= 0 AND tax_minor >= 0 AND total_minor = subtotal_minor + tax_minor);
ALTER TABLE "billing"."wallets"
  ADD CONSTRAINT "wallets_balance_check" CHECK (balance_minor >= 0);
ALTER TABLE "billing"."credits"
  ADD CONSTRAINT "credits_remaining_check" CHECK (remaining >= 0);
ALTER TABLE "billing"."ledger_entries"
  ADD CONSTRAINT "ledger_entries_amount_check" CHECK (amount_minor > 0);
