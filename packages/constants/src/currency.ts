/**
 * Local currency pricing. Prices are set in one currency (usually NPR) and
 * shown and charged in the payer's own currency at a recent exchange rate.
 * Rates are "units per 1 base", where the base is usually USD.
 */

import { COUNTRY_CURRENCY, isCountryCode } from './geo';

/** A country's currency ("NP" -> "NPR"), or null when the country is unknown. */
const knownCurrency = (country: string | null | undefined): string | null => {
  const c = country?.trim().toUpperCase();
  return c && isCountryCode(c) ? COUNTRY_CURRENCY[c] : null;
};

/** "en-NP" or "ne_NP" -> "NPR". Locales without a known region give null. */
export function currencyForLocale(locale: string | null | undefined): string | null {
  return knownCurrency(locale?.split(/[-_]/).find((p, i) => i > 0 && /^[A-Za-z]{2}$/.test(p)));
}

/** A visitor's currency from a CDN country header such as cf-ipcountry, or null. */
export const currencyForVisitorCountry = knownCurrency;

/** Currencies NearFeeds can show and charge in, unless an admin narrows the list. */
export const DEFAULT_CHARGE_CURRENCIES = [
  'NPR',
  'USD',
  'EUR',
  'GBP',
  'INR',
  'AUD',
  'CAD',
  'JPY',
  'AED',
  'SAR',
  'QAR',
  'KWD',
  'MYR',
  'SGD',
  'HKD',
  'KRW',
  'CHF',
  'NZD',
  'SEK',
  'NOK',
  'DKK',
  'PLN',
  'CNY',
  'THB',
  'BDT',
  'LKR',
  'PKR',
  'ZAR',
] as const;

/** Currencies PayPal accepts (those it treats as whole numbers are left out). */
export const PAYPAL_CURRENCIES = [
  'AUD',
  'BRL',
  'CAD',
  'CNY',
  'CZK',
  'DKK',
  'EUR',
  'HKD',
  'ILS',
  'JPY',
  'MYR',
  'MXN',
  'NZD',
  'NOK',
  'PHP',
  'PLN',
  'GBP',
  'SGD',
  'SEK',
  'CHF',
  'THB',
  'USD',
] as const;

/** Exchange rates as stored: units of each currency per 1 base. */
export interface FxTable {
  base: string;
  rates: Record<string, number>;
  /** ISO time the source published or we fetched them. */
  fetchedAt: string;
  source?: string;
}

/** Units of `to` for one unit of `from`, or null when a rate is missing. */
export function fxRate(from: string, to: string, table: FxTable | null): number | null {
  const f = from.toUpperCase();
  const t = to.toUpperCase();
  if (f === t) return 1;
  if (!table) return null;
  const rf = f === table.base ? 1 : table.rates[f];
  const rt = t === table.base ? 1 : table.rates[t];
  if (!rf || !rt || !Number.isFinite(rf) || !Number.isFinite(rt)) return null;
  return rt / rf;
}

/** Whole digits after the point a currency uses for amounts. */
const ZERO_DECIMAL = new Set([
  'JPY',
  'KRW',
  'VND',
  'CLP',
  'ISK',
  'UGX',
  'XAF',
  'XOF',
  'PYG',
  'RWF',
]);
const THREE_DECIMAL = new Set(['KWD', 'BHD', 'OMR', 'JOD', 'TND', 'IQD']);

export const minorDigits = (currency: string): number => {
  const c = currency.toUpperCase();
  return ZERO_DECIMAL.has(c) ? 0 : THREE_DECIMAL.has(c) ? 3 : 2;
};

/**
 * Converts an amount in minor units between currencies. A markup (percent)
 * covers the payment provider's conversion cost; it never applies when the
 * currency stays the same. Returns null when there is no rate.
 */
export function convertMinor(
  minor: number,
  from: string,
  to: string,
  table: FxTable | null,
  markupPercent = 0,
): number | null {
  if (from.toUpperCase() === to.toUpperCase()) return minor;
  const rate = fxRate(from, to, table);
  if (rate === null) return null;
  const major = (minor / 10 ** minorDigits(from)) * rate * (1 + Math.max(0, markupPercent) / 100);
  const out = Math.round(major * 10 ** minorDigits(to));
  // Three-decimal currencies are charged in whole tens (Stripe requires it).
  return minorDigits(to) === 3 ? Math.round(out / 10) * 10 : out;
}
