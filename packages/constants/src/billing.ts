/**
 * Billing and monetization (SRS Part 9). Everything ships switched off: no
 * one pays until a Super Admin turns charging and a payment requirement on.
 * Amounts are whole minor units (paisa, cents) to avoid rounding errors.
 */

/** What a package sells. */
export const PRODUCT_KINDS = [
  'job_post',
  'premium_job',
  'listing_post',
  'featured_listing',
  'org_verification',
  'sponsored_ad',
  'event_hosting',
  'wallet_topup',
] as const;
export type ProductKind = (typeof PRODUCT_KINDS)[number];

export const PRODUCT_KIND_LABELS: Record<ProductKind, string> = {
  job_post: 'Job posting',
  premium_job: 'Premium job boost',
  listing_post: 'Business listing',
  featured_listing: 'Featured listing boost',
  org_verification: 'Organization verification',
  sponsored_ad: 'Sponsored ad',
  event_hosting: 'Event hosting',
  wallet_topup: 'Wallet top-up',
};

export const PRODUCT_KIND_HINTS: Record<ProductKind, string> = {
  job_post: 'Publish job vacancies. A pack can include several posts.',
  premium_job:
    'Shown first in nearby search, marked Premium, reaches candidates farther away and is sent to matching job seekers.',
  listing_post: 'Publish a shop, restaurant, stay, offer or tour on Explore.',
  featured_listing: 'Shown first on Explore with a Featured badge and a wider reach.',
  org_verification: 'Get your organization checked and earn the Business Verified badge.',
  sponsored_ad: 'Run a sponsored reel on Earn for a number of rewarded views.',
  event_hosting: 'Host one event on Explore, by yourself or for your organization.',
  wallet_topup: 'Add money to your NearFeeds wallet to pay instantly later.',
};

/** Kinds that boost a listing that already exists. */
export const BOOST_KINDS: readonly ProductKind[] = ['premium_job', 'featured_listing'];

/** Kinds whose payment can be made compulsory before the thing is created or published. */
export const GATED_KINDS = [
  'job_post',
  'listing_post',
  'org_verification',
  'sponsored_ad',
  'event_hosting',
] as const;
export type GatedKind = (typeof GATED_KINDS)[number];

export const PROMOTION_TIERS = ['featured', 'premium'] as const;
export type PromotionTier = (typeof PROMOTION_TIERS)[number];

export const PAYMENT_METHODS = ['wallet', 'esewa', 'khalti', 'stripe', 'bank_transfer'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  wallet: 'NearFeeds wallet',
  esewa: 'eSewa',
  khalti: 'Khalti',
  stripe: 'Card (Visa, Mastercard and more)',
  bank_transfer: 'Bank transfer or deposit',
};

/** Methods that redirect to a payment provider. */
export const GATEWAY_METHODS: readonly PaymentMethod[] = ['esewa', 'khalti', 'stripe'];

export const ORDER_STATUSES = [
  'pending',
  'awaiting_verification',
  'paid',
  'failed',
  'cancelled',
  'refunded',
] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  pending: 'Waiting for payment',
  awaiting_verification: 'Checking your payment',
  paid: 'Paid',
  failed: 'Failed',
  cancelled: 'Cancelled',
  refunded: 'Refunded',
};

/** System settings that control charging. All default to off (SRS 23, 56). */
export const BILLING_SETTINGS = {
  CHARGING_ENABLED: 'billing.charging_enabled',
  PAYMENT_COLLECTION_ENABLED: 'billing.payment_collection_enabled',
  PREMIUM_ENABLED: 'listings.premium_enabled',
  TAX_PERCENT: 'billing.tax_percent',
  TAX_LABEL: 'billing.tax_label',
  REQUIRE_JOB_POST: 'billing.require_payment.job_post',
  REQUIRE_LISTING_POST: 'billing.require_payment.listing_post',
  REQUIRE_ORG_VERIFICATION: 'billing.require_payment.org_verification',
  REQUIRE_SPONSORED_AD: 'billing.require_payment.sponsored_ad',
  REQUIRE_EVENT_HOSTING: 'billing.require_payment.event_hosting',
} as const;

export const REQUIRE_PAYMENT_SETTING: Record<GatedKind, string> = {
  job_post: BILLING_SETTINGS.REQUIRE_JOB_POST,
  listing_post: BILLING_SETTINGS.REQUIRE_LISTING_POST,
  org_verification: BILLING_SETTINGS.REQUIRE_ORG_VERIFICATION,
  sponsored_ad: BILLING_SETTINGS.REQUIRE_SPONSORED_AD,
  event_hosting: BILLING_SETTINGS.REQUIRE_EVENT_HOSTING,
};

/** Switching any of these on starts taking money, so it needs a fresh authenticator code. */
export const CHARGING_SWITCHES: readonly string[] = [
  BILLING_SETTINGS.CHARGING_ENABLED,
  BILLING_SETTINGS.PAYMENT_COLLECTION_ENABLED,
  BILLING_SETTINGS.PREMIUM_ENABLED,
  ...Object.values(REQUIRE_PAYMENT_SETTING),
];

export const BILLING_RULES = {
  /** An unpaid order stops accepting payment after this long. */
  orderTtlMinutes: 60,
  maxTopupMinor: 10_000_000,
  minTopupMinor: 1_000,
  maxPackages: 100,
  /** Premium jobs reach candidates this many times farther than their radius. */
  premiumReachMultiplier: 2,
} as const;

/** Currencies whose amounts have no minor unit. */
const ZERO_DECIMAL = new Set(['JPY', 'KRW', 'VND', 'CLP', 'ISK', 'UGX', 'XAF', 'XOF']);

export const minorDigits = (currency: string): number =>
  ZERO_DECIMAL.has(currency.toUpperCase()) ? 0 : 2;

/** 150000 NPR minor units -> 1500 major. */
export const toMajor = (minor: number, currency: string): number =>
  minor / 10 ** minorDigits(currency);

export const toMinor = (major: number, currency: string): number =>
  Math.round(major * 10 ** minorDigits(currency));

/** "Rs 1,500" or "$12.50" for an amount in minor units. */
export function formatMinor(minor: number, currency: string, locale = 'en'): string {
  const digits = minorDigits(currency);
  const value = toMajor(minor, currency);
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      minimumFractionDigits: Number.isInteger(value) ? 0 : digits,
      maximumFractionDigits: digits,
    }).format(value);
  } catch {
    return `${currency} ${value.toFixed(digits)}`;
  }
}

/** Tax on a price, rounded half up, in minor units. */
export const taxOn = (minor: number, percent: number): number =>
  percent > 0 ? Math.round((minor * percent) / 100) : 0;
