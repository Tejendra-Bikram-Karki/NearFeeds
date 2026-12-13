export const APP_NAME = 'NearFeeds';
export const APP_TAGLINE = 'Opportunities Around You.';

/** Phase 1 launch market and currency (SRS Part 1). */
export const DEFAULT_COUNTRY_CODE = 'NP';
export const DEFAULT_CURRENCY = 'NPR';
export const DEFAULT_LOCALE = 'en';
export const SUPPORTED_LOCALES = ['en', 'ne'] as const;
export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];
