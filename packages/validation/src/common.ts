import {
  clampRadiusKm,
  CURRENCY_CODES,
  isCountryCode,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
} from '@nearfeeds/constants';
import { z } from 'zod';

export const uuidSchema = z.uuid();

/** WGS84 latitude and longitude in decimal degrees. */
export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});
export type Coordinates = z.infer<typeof coordinatesSchema>;

/** Newest first (the default everywhere) or oldest first. */
export const LIST_ORDERS = ['newest', 'oldest'] as const;
export type ListOrder = (typeof LIST_ORDERS)[number];
export const listOrderSchema = z.enum(LIST_ORDERS).default('newest');

/** A discovery radius in kilometres, within the supported range. */
export const radiusKmSchema = z
  .number()
  .min(MIN_RADIUS_KM)
  .max(MAX_RADIUS_KM)
  .transform((km) => clampRadiusKm(km));

/** An ISO 3166-1 alpha-2 country code, such as "NP", "US" or "GB". */
export const countryCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => isCountryCode(c), 'Choose a country.');

/** An ISO 4217 currency code, such as "NPR", "USD" or "EUR". */
export const currencySchema = z
  .string()
  .trim()
  .toUpperCase()
  .refine((c) => CURRENCY_CODES.includes(c), 'Choose a currency.');

/** Optional currency: an empty string means "use the local one". */
export const optionalCurrencySchema = z
  .union([z.literal(''), z.null(), currencySchema])
  .optional()
  .transform((v) => v || undefined);

/** Optional country: an empty string means "not set". */
export const optionalCountrySchema = z
  .union([z.literal(''), z.null(), countryCodeSchema])
  .optional()
  .transform((v) => v || undefined);

/** An IANA time zone such as "Asia/Kathmandu" or "America/New_York". */
export const timeZoneSchema = z
  .string()
  .trim()
  .max(64)
  .refine((tz) => {
    try {
      new Intl.DateTimeFormat('en', { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }, 'Choose a valid time zone.');
