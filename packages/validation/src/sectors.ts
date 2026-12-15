import { BUSINESS_LISTING_RULES as R, MAX_RADIUS_KM, MIN_RADIUS_KM } from '@nearfeeds/constants';
import { z } from 'zod';
import { phoneSchema } from './auth';
import { optionalCurrencySchema } from './common';
import { optionalText } from './organizations';

const optionalInt = (min: number, max: number) =>
  z
    .union([z.literal(''), z.null(), z.coerce.number().int().min(min).max(max)])
    .optional()
    .transform((v) => (v === '' || v === null ? undefined : v));

const optionalDate = z
  .union([z.literal(''), z.null(), z.coerce.date()])
  .optional()
  .transform((v) => (v === '' || v === null ? undefined : v));

/** A platform admin's change to a sector. */
export const sectorUpdateSchema = z
  .object({
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Change at least one field.');
export type SectorUpdateInput = z.output<typeof sectorUpdateSchema>;

/**
 * A business listing: a place, an offer or a tour. Which fields matter depends
 * on the sector's kind, which the API checks (offers need an end date).
 */
export const businessListingSchema = z
  .object({
    sector: z.string().trim().min(2).max(50),
    branchId: z.uuid('Choose the branch where customers find you.'),
    categoryId: z
      .union([z.literal(''), z.null(), z.uuid()])
      .optional()
      .transform((v) => v || undefined),
    title: z
      .string()
      .trim()
      .min(3, 'Give it a name of at least 3 characters.')
      .max(150, 'Keep the name under 150 characters.'),
    description: z
      .string()
      .trim()
      .min(20, 'Describe it in at least 20 characters.')
      .max(5000, 'Keep the description under 5,000 characters.'),
    priceMin: optionalInt(0, 100_000_000),
    priceMax: optionalInt(0, 100_000_000),
    currency: optionalCurrencySchema,
    priceUnit: optionalText(30),
    discountPercent: optionalInt(1, R.maxDiscountPercent),
    offerCode: optionalText(30),
    startsAt: optionalDate,
    endsAt: optionalDate,
    durationDays: optionalInt(1, 60),
    phone: z
      .union([z.literal(''), phoneSchema])
      .optional()
      .transform((v) => v || undefined),
    website: z
      .union([z.literal(''), z.url({ protocol: /^https?$/, message: 'Enter a full web address.' })])
      .optional()
      .transform((v) => v || undefined),
    openingHours: optionalText(200),
    features: z
      .array(z.string().trim().min(1).max(40))
      .max(R.maxFeatures, `Add up to ${R.maxFeatures} features.`)
      .default([]),
    imageIds: z.array(z.uuid()).max(R.maxImages, `Add up to ${R.maxImages} photos.`).default([]),
    lifetimeDays: z.coerce
      .number()
      .int()
      .refine((n) => (R.lifetimes as readonly number[]).includes(n), 'Choose how long it stays up.')
      .default(90),
  })
  .superRefine((v, ctx) => {
    if (v.priceMin !== undefined && v.priceMax !== undefined && v.priceMax < v.priceMin) {
      ctx.addIssue({
        code: 'custom',
        path: ['priceMax'],
        message: 'The highest price must be at least the lowest.',
      });
    }
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'End after it starts.' });
    }
  });
export type BusinessListingInput = z.input<typeof businessListingSchema>;

/** Nearby search in one sector. Without a point, newest first everywhere. */
export const exploreQuerySchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM).default(10),
  q: optionalText(100),
  category: optionalText(80),
  page: z.coerce.number().int().min(1).max(200).default(1),
});

export const listingListQuerySchema = z.object({
  status: z
    .enum(['draft', 'pending_approval', 'published', 'paused', 'closed', 'rejected'])
    .optional(),
});

export const adminListingQuerySchema = z.object({
  status: z.enum(['pending_approval', 'published', 'rejected']).optional(),
  q: z.string().trim().max(100).optional(),
});

/** An admin's import of places around a point from OpenStreetMap. */
export const placeImportSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.5).max(10).default(3),
  limit: z.coerce.number().int().min(1).max(300).default(100),
});
