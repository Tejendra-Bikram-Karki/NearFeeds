import {
  BUSINESS_KINDS,
  BUSINESS_LISTING_RULES as R,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
  SECTOR_EMOJI,
  SECTOR_FIELD_RULES as F,
  SECTOR_FIELD_TYPES,
  type SectorField,
  type SectorFieldValue,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { phoneSchema } from './auth';
import { optionalCurrencySchema } from './common';
import { locationInputSchema, optionalText } from './organizations';

const optionalInt = (min: number, max: number) =>
  z
    .union([z.literal(''), z.null(), z.coerce.number().int().min(min).max(max)])
    .optional()
    .transform((v) => (v === '' || v === null ? undefined : v));

const optionalDate = z
  .union([z.literal(''), z.null(), z.coerce.date()])
  .optional()
  .transform((v) => (v === '' || v === null ? undefined : v));

/** One extra field on a sector's listings, as an admin defines it. */
export const sectorFieldSchema = z
  .object({
    key: z
      .string()
      .trim()
      .regex(
        /^[a-z][a-z0-9_]{1,39}$/,
        'Use 2 to 40 lowercase letters, digits or _, starting with a letter.',
      ),
    label: z.string().trim().min(1, 'Give the field a name.').max(60),
    type: z.enum(SECTOR_FIELD_TYPES),
    required: z.boolean().default(false),
    options: z
      .array(z.string().trim().min(1).max(60))
      .max(F.maxOptions, `Add up to ${F.maxOptions} choices.`)
      .default([]),
    help: z
      .string()
      .trim()
      .max(200)
      .nullish()
      .transform((v) => v || null),
    showOnCard: z.boolean().default(false),
  })
  .superRefine((v, ctx) => {
    if ((v.type === 'choice' || v.type === 'multi_choice') && v.options.length < 2) {
      ctx.addIssue({ code: 'custom', path: ['options'], message: 'Add at least two choices.' });
    }
    if (new Set(v.options.map((o) => o.toLowerCase())).size !== v.options.length) {
      ctx.addIssue({
        code: 'custom',
        path: ['options'],
        message: 'Each choice must be different.',
      });
    }
  })
  .transform((v): SectorField => ({
    ...v,
    options: v.type === 'choice' || v.type === 'multi_choice' ? v.options : [],
  }));

export const sectorFieldsSchema = z
  .array(sectorFieldSchema)
  .max(F.maxFields, `A sector can have up to ${F.maxFields} extra fields.`)
  .superRefine((fields, ctx) => {
    const seen = new Set<string>();
    fields.forEach((f, i) => {
      if (seen.has(f.key)) {
        ctx.addIssue({
          code: 'custom',
          path: [i, 'key'],
          message: `Two fields use the key "${f.key}".`,
        });
      }
      seen.add(f.key);
    });
  });

const sectorIcon = z.string().refine((v) => v in SECTOR_EMOJI, 'Choose an icon from the list.');

/** A platform admin's new sector. Only business kinds can be created without code. */
export const sectorCreateSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(
      /^[a-z][a-z0-9-]{1,48}[a-z0-9]$/,
      'Use 3 to 50 lowercase letters, digits or dashes, for example "car-rentals".',
    ),
  name: z.string().trim().min(2, 'Give the sector a name.').max(100),
  description: z.string().trim().max(500).optional(),
  icon: sectorIcon.default('store'),
  kind: z.enum(BUSINESS_KINDS),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(100),
});
export type SectorCreateInput = z.output<typeof sectorCreateSchema>;

/** A platform admin's change to a sector. */
export const sectorUpdateSchema = z
  .object({
    isActive: z.boolean().optional(),
    name: z.string().trim().min(2).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
    icon: sectorIcon.optional(),
    kind: z.enum(BUSINESS_KINDS).optional(),
    fields: sectorFieldsSchema.optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Change at least one field.');
export type SectorUpdateInput = z.output<typeof sectorUpdateSchema>;

/** A category inside a sector. */
export const categoryCreateSchema = z.object({
  name: z.string().trim().min(2, 'Give the category a name.').max(100),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(100),
});
export const categoryUpdateSchema = z
  .object({
    name: z.string().trim().min(2).max(100).optional(),
    isActive: z.boolean().optional(),
    sortOrder: z.coerce.number().int().min(0).max(10_000).optional(),
  })
  .refine((v) => Object.values(v).some((x) => x !== undefined), 'Change at least one field.');

const fieldValue = z.union([
  z.string().max(F.maxLongTextLength),
  z.number(),
  z.boolean(),
  z.null(),
]);

/**
 * Checks a listing's extra field values against its sector's fields. Returns
 * the cleaned values (unknown keys and blanks dropped) or an error per field.
 */
export function checkSectorFieldValues(
  fields: readonly SectorField[],
  values: Record<string, unknown>,
): { values: Record<string, SectorFieldValue>; errors: { path: string; message: string }[] } {
  const clean: Record<string, SectorFieldValue> = {};
  const errors: { path: string; message: string }[] = [];
  for (const f of fields) {
    const raw = values[f.key];
    const blank = raw === undefined || raw === null || (typeof raw === 'string' && !raw.trim());
    const fail = (message: string) => errors.push({ path: `fields.${f.key}`, message });
    if (blank) {
      if (f.required && f.type !== 'yes_no') fail(`${f.label} is required.`);
      continue;
    }
    const text = typeof raw === 'string' ? raw.trim() : String(raw);
    switch (f.type) {
      case 'text':
      case 'long_text': {
        const max = f.type === 'text' ? F.maxTextLength : F.maxLongTextLength;
        if (text.length > max) fail(`Keep ${f.label} under ${max} characters.`);
        else clean[f.key] = text;
        break;
      }
      case 'number': {
        const n = typeof raw === 'number' ? raw : Number(text);
        if (!Number.isFinite(n)) fail(`${f.label} must be a number.`);
        else clean[f.key] = n;
        break;
      }
      case 'yes_no':
        clean[f.key] = raw === true || text === 'true' || text === 'yes';
        break;
      case 'choice':
        if (!f.options.includes(text)) fail(`Choose ${f.label} from the list.`);
        else clean[f.key] = text;
        break;
      case 'date':
        if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(Date.parse(text))) {
          fail(`${f.label} must be a date.`);
        } else clean[f.key] = text;
        break;
      case 'link':
        if (!/^https?:\/\/\S+\.\S+/.test(text) || text.length > 300) {
          fail(`${f.label} must be a full web address.`);
        } else clean[f.key] = text;
        break;
      case 'multi_choice': {
        // Saved as one string, choices separated by "; ".
        const picked = (Array.isArray(raw) ? raw.map(String) : text.split(';'))
          .map((o) => o.trim())
          .filter(Boolean);
        const unknown = picked.filter((o) => !f.options.includes(o));
        if (unknown.length) fail(`Choose ${f.label} from the list.`);
        else if (picked.length) clean[f.key] = [...new Set(picked)].join('; ');
        else if (f.required) fail(`${f.label} is required.`);
        break;
      }
      case 'email':
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(text) || text.length > 200) {
          fail(`${f.label} must be an email address.`);
        } else clean[f.key] = text.toLowerCase();
        break;
      case 'phone': {
        const digits = text.replace(/[\s().-]/g, '');
        if (!/^\+?\d{6,16}$/.test(digits)) fail(`${f.label} must be a phone number.`);
        else clean[f.key] = digits;
        break;
      }
      case 'time':
        if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) fail(`${f.label} must be a time like 09:30.`);
        else clean[f.key] = text;
        break;
    }
  }
  return { values: clean, errors };
}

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
    /**
     * The exact spot, when it is not at the branch. Null clears it (the branch is used);
     * leaving it out keeps what was saved.
     */
    location: locationInputSchema.nullish(),
    /** Values for the sector's extra fields, checked against them by the API. */
    fields: z.record(z.string().max(40), fieldValue).default({}),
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
  /** Newest first by default; "nearest" needs a point. */
  sort: z.enum(['newest', 'oldest', 'nearest']).default('newest'),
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
/** One place in a spreadsheet import. Only name and position are needed. */
export const placeRowSchema = z.object({
  name: z.string().trim().min(1).max(150),
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  category: z.string().trim().max(80).optional(),
  address: z.string().trim().max(200).optional(),
  city: z.string().trim().max(100).optional(),
  phone: z.string().trim().max(40).optional(),
  website: z.string().trim().max(300).optional(),
  hours: z.string().trim().max(200).optional(),
  description: z.string().trim().max(2000).optional(),
  /** Separated by ";" or "|", such as "Wi-Fi; Parking". */
  features: z.string().trim().max(500).optional(),
});

export const placeRowsImportSchema = z.object({
  rows: z.array(placeRowSchema).min(1).max(500),
});

export const placeImportSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radiusKm: z.coerce.number().min(0.5).max(10).default(3),
  limit: z.coerce.number().int().min(1).max(300).default(100),
});
