/**
 * Billing and monetization (SRS Part 9). Everything ships switched off: no
 * one pays until a Super Admin turns charging and a payment requirement on.
 * Amounts are whole minor units (paisa, cents) to avoid rounding errors.
 */
import { PAYPAL_CURRENCIES, minorDigits } from './currency';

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

export const PAYMENT_METHODS = [
  'wallet',
  'esewa',
  'khalti',
  'connectips',
  'stripe',
  'paypal',
  'bank_transfer',
] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_METHOD_LABELS: Record<PaymentMethod, string> = {
  wallet: 'NearFeeds wallet',
  esewa: 'eSewa',
  khalti: 'Khalti',
  connectips: 'connectIPS (pay from any Nepali bank account)',
  stripe: 'Card (Visa, Mastercard and more)',
  paypal: 'PayPal',
  bank_transfer: 'Bank transfer or deposit',
};

/** Methods that redirect to a payment provider. */
export const GATEWAY_METHODS: readonly PaymentMethod[] = [
  'esewa',
  'khalti',
  'connectips',
  'stripe',
  'paypal',
];

/** Methods that take money in Nepal only, and international ones. */
export const NATIONAL_METHODS: readonly PaymentMethod[] = ['esewa', 'khalti', 'connectips'];
export const INTERNATIONAL_METHODS: readonly PaymentMethod[] = ['stripe', 'paypal'];

/**
 * Currencies a method can charge in. Missing means any currency. An order in
 * another currency is re-priced into the method's first currency at checkout.
 */
export const METHOD_CURRENCIES: Partial<Record<PaymentMethod, readonly string[]>> = {
  esewa: ['NPR'],
  khalti: ['NPR'],
  connectips: ['NPR'],
  paypal: PAYPAL_CURRENCIES,
};

/** The currency an order is charged in when paid with a method. */
export function chargeCurrencyFor(method: PaymentMethod, orderCurrency: string): string {
  const allowed = METHOD_CURRENCIES[method];
  if (!allowed || allowed.includes(orderCurrency)) return orderCurrency;
  return allowed.includes('USD') ? 'USD' : allowed[0]!;
}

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
  /** Per sector: { [sectorSlug]: 'required' | 'free' }. Missing sectors follow the switch above. */
  SECTOR_RULES: 'billing.sector_rules',
  /** Show and charge prices in the payer's own currency. */
  FX_ENABLED: 'billing.fx_enabled',
  /** Added on top of a converted price to cover the provider's conversion cost. */
  FX_MARKUP_PERCENT: 'billing.fx_markup_percent',
  FX_REFRESH_HOURS: 'billing.fx_refresh_hours',
  FX_CHARGE_CURRENCIES: 'billing.fx_charge_currencies',
  FX_SOURCE_URLS: 'billing.fx_source_urls',
  /** Admin-set rates (units per 1 USD) that win over fetched ones. */
  FX_OVERRIDES: 'billing.fx_overrides',
  /** The last fetched rates (an FxTable). Written by the API. */
  FX_RATES: 'billing.fx_rates',
} as const;

/** How a sector treats paying for a listing. */
export const SECTOR_PAYMENT_RULES = ['inherit', 'required', 'free'] as const;
export type SectorPaymentRule = (typeof SECTOR_PAYMENT_RULES)[number];

/** Free, no-key sources of daily exchange rates, tried in order. */
export const DEFAULT_FX_SOURCES = [
  'https://open.er-api.com/v6/latest/USD',
  'https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@latest/v1/currencies/usd.json',
] as const;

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
