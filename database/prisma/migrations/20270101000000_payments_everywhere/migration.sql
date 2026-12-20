-- Payments across every sector: receipts, local currency pricing, sector-only credits.

-- AlterEnum
ALTER TYPE "talent"."DocumentKind" ADD VALUE IF NOT EXISTS 'payment_proof';

-- AlterTable: what an order cost before it was converted into the payer's currency
ALTER TABLE "billing"."orders"
    ADD COLUMN "base_currency" CHAR(3),
    ADD COLUMN "base_subtotal_minor" INTEGER,
    ADD COLUMN "base_tax_minor" INTEGER,
    ADD COLUMN "fx_rate" DOUBLE PRECISION;

-- AlterTable: credits bought with a sector-only package
ALTER TABLE "billing"."credits" ADD COLUMN "sector_slug" VARCHAR(50);
