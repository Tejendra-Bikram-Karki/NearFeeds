import { BILLING_RULES, PAYMENT_METHODS, PRODUCT_KINDS } from '@nearfeeds/constants';
import { z } from 'zod';
import { currencySchema } from './common';
import { optionalText } from './organizations';

export const billingPackageSchema = z
  .object({
    code: z
      .string()
      .trim()
      .toLowerCase()
      .regex(/^[a-z0-9][a-z0-9-]{1,58}[a-z0-9]$/, 'Use lowercase letters, digits and dashes.'),
    kind: z.enum(PRODUCT_KINDS),
    name: z.string().trim().min(2).max(100),
    description: optionalText(1000),
    /** In minor units (paisa, cents). */
    priceMinor: z.coerce.number().int().min(0).max(1_000_000_000),
    currency: currencySchema.default('NPR'),
    quantity: z.coerce.number().int().min(1).max(1000).default(1),
    durationDays: z
      .union([z.literal(''), z.null(), z.coerce.number().int().min(1).max(3650)])
      .optional()
      .transform((v) => (v === '' || v === undefined ? null : v)),
    adViews: z
      .union([z.literal(''), z.null(), z.coerce.number().int().min(1).max(10_000_000)])
      .optional()
      .transform((v) => (v === '' || v === undefined ? null : v)),
    perks: z.array(z.string().trim().min(1).max(80)).max(12).default([]),
    sectorSlug: z
      .string()
      .trim()
      .max(50)
      .nullish()
      .transform((v) => v || null),
    isActive: z.boolean().default(true),
    highlight: z.boolean().default(false),
    sortOrder: z.coerce.number().int().min(0).max(10_000).default(100),
  })
  .superRefine((v, ctx) => {
    if ((v.kind === 'premium_job' || v.kind === 'featured_listing') && !v.durationDays) {
      ctx.addIssue({ code: 'custom', path: ['durationDays'], message: 'Boosts need a duration.' });
    }
    if (v.kind === 'sponsored_ad' && !v.adViews) {
      ctx.addIssue({ code: 'custom', path: ['adViews'], message: 'Say how many views it buys.' });
    }
  });
export type BillingPackageInput = z.output<typeof billingPackageSchema>;

export const billingPackageUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  description: optionalText(1000),
  priceMinor: z.coerce.number().int().min(0).max(1_000_000_000).optional(),
  currency: currencySchema.optional(),
  quantity: z.coerce.number().int().min(1).max(1000).optional(),
  durationDays: z.coerce.number().int().min(1).max(3650).nullable().optional(),
  adViews: z.coerce.number().int().min(1).max(10_000_000).nullable().optional(),
  perks: z.array(z.string().trim().min(1).max(80)).max(12).optional(),
  sectorSlug: z.string().trim().max(50).nullable().optional(),
  isActive: z.boolean().optional(),
  highlight: z.boolean().optional(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
});

/** Per-sector payment rules and local currency settings (admin). */
export const sectorRulesSchema = z.object({
  rules: z.record(z.string().trim().min(1).max(50), z.enum(['inherit', 'required', 'free'])),
});

export const fxSettingsSchema = z.object({
  /** Units per 1 USD that win over fetched rates. Empty clears an override. */
  overrides: z.record(
    z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/),
    z.coerce.number().positive().max(1e9).nullable(),
  ),
});

/** A payment method's settings. Secret fields left blank keep the saved secret. */
export const paymentGatewaySchema = z.object({
  enabled: z.boolean().optional(),
  mode: z.enum(['test', 'live']).optional(),
  displayName: z.string().trim().min(2).max(60).optional(),
  instructions: z.string().trim().max(2000).nullable().optional(),
  sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  publicConfig: z.record(z.string().max(60), z.string().trim().max(300)).optional(),
  // connectIPS private keys are PEM blocks of a few kilobytes.
  secrets: z.record(z.string().max(60), z.string().trim().max(8000)).optional(),
});

/** Start paying for a package, optionally for one job, listing or ad. */
export const checkoutSchema = z
  .object({
    packageId: z.uuid().optional(),
    kind: z.literal('wallet_topup').optional(),
    /** Wallet top-ups only, in minor units. */
    amountMinor: z.coerce
      .number()
      .int()
      .min(BILLING_RULES.minTopupMinor)
      .max(BILLING_RULES.maxTopupMinor)
      .optional(),
    organizationId: z.uuid(),
    targetType: z.enum(['listing', 'ad']).optional(),
    targetId: z.uuid().optional(),
    /** The payer's currency; prices are converted when a rate is known. */
    currency: z
      .string()
      .trim()
      .toUpperCase()
      .regex(/^[A-Z]{3}$/)
      .optional(),
    /** Sent again on retries so a double click never makes two orders. */
    idempotencyKey: z.string().trim().min(8).max(100),
  })
  .refine((v) => Boolean(v.packageId) !== (v.kind === 'wallet_topup'), {
    message: 'Choose a package or a wallet top-up.',
  })
  .refine((v) => v.kind !== 'wallet_topup' || v.amountMinor !== undefined, {
    path: ['amountMinor'],
    message: 'Enter how much to add.',
  })
  .refine((v) => Boolean(v.targetType) === Boolean(v.targetId), {
    message: 'Say what the payment is for.',
  });
export type CheckoutInput = z.output<typeof checkoutSchema>;

export const payOrderSchema = z.object({
  method: z.enum(PAYMENT_METHODS),
  /** Bank transfers: the payer's transfer reference, and an optional receipt. */
  payerReference: optionalText(100),
  proofDocumentId: z.uuid().optional(),
});
export type PayOrderInput = z.output<typeof payOrderSchema>;

/** What the provider sent back to the return page, checked again on the server. */
export const confirmOrderSchema = z.object({
  data: z.string().max(5000).optional(),
  pidx: z.string().max(100).optional(),
  session_id: z.string().max(300).optional(),
  /** PayPal sends its order id back as ?token=. */
  token: z.string().max(100).optional(),
  /** connectIPS sends ?TXNID=. */
  TXNID: z.string().max(40).optional(),
});

export const adminOrdersQuerySchema = z.object({
  status: z
    .enum(['pending', 'awaiting_verification', 'paid', 'failed', 'cancelled', 'refunded', 'all'])
    .default('all'),
  method: z.enum(PAYMENT_METHODS).optional(),
  organizationId: z.uuid().optional(),
  q: z.string().trim().max(100).optional(),
});

export const adminOrderDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: optionalText(500),
});

export const refundSchema = z.object({
  to: z.enum(['wallet', 'original']),
  note: optionalText(500),
});

export const walletAdjustSchema = z.object({
  deltaMinor: z.coerce
    .number()
    .int()
    .refine((n) => n !== 0, 'Enter an amount.'),
  note: z.string().trim().min(3, 'Say why.').max(300),
});

export const creditGrantSchema = z.object({
  kind: z.enum(['job_post', 'listing_post', 'org_verification', 'sponsored_ad']),
  quantity: z.coerce.number().int().min(1).max(1000),
  adViews: z.coerce.number().int().min(1).max(10_000_000).optional(),
  days: z.coerce.number().int().min(1).max(3650).optional(),
  note: z.string().trim().min(3).max(300),
});
