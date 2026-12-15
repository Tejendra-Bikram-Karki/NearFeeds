export const APP_NAME = 'NearFeeds';
export const APP_TAGLINE = 'Opportunities Around You.';

/**
 * Where a record falls back to when nothing tells us its country or currency.
 * NearFeeds works in every country; forms prefill from the place or the
 * reader's browser, so these only apply to old rows and API calls without one.
 */
export const DEFAULT_CURRENCY = 'USD';
export const DEFAULT_TIMEZONE = 'UTC';
export const DEFAULT_LOCALE = 'en';
export const SUPPORTED_LOCALES = ['en', 'ne'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
