import {
  EVENT_RESPONSES,
  EVENT_RULES as R,
  EVENT_STATUSES,
  EVENT_TYPES,
  EVENT_WHEN,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { phoneSchema } from './auth';
import { currencySchema, optionalCountrySchema, timeZoneSchema } from './common';
import { optionalText } from './organizations';
import { sectorFieldSchema } from './sectors';

const DAY_MS = 86_400_000;

const optionalPhone = z
  .union([z.literal(''), z.null(), phoneSchema])
  .optional()
  .transform((v) => v || undefined);

const optionalEmail = z
  .union([z.literal(''), z.null(), z.email('Enter a valid email address.').max(200)])
  .optional()
  .transform((v) => v || undefined);

/** Extra questions an organizer adds to the sign-up form. */
export const eventFormFieldsSchema = z
  .array(sectorFieldSchema)
  .max(R.maxFormFields, `Add up to ${R.maxFormFields} questions.`)
  .default([])
  .superRefine((fields, ctx) => {
    const seen = new Set<string>();
    fields.forEach((f, i) => {
      if (seen.has(f.key)) {
        ctx.addIssue({ code: 'custom', path: [i, 'key'], message: 'Two questions are the same.' });
      }
      seen.add(f.key);
    });
  });

/** Everything an organizer writes about an event. Saving replaces the whole event. */
export const eventInputSchema = z
  .object({
    type: z.enum(EVENT_TYPES, 'Choose what kind of event it is.'),
    title: z.string().trim().min(4, 'Give the event a topic.').max(R.titleMax),
    description: z
      .string()
      .trim()
      .min(20, 'Describe the event in a few sentences.')
      .max(R.descriptionMax),
    audience: optionalText(R.audienceMax),
    team: z
      .array(
        z.object({
          name: z.string().trim().min(2, 'Add a name.').max(100),
          role: optionalText(80),
        }),
      )
      .max(R.maxTeam, `Add up to ${R.maxTeam} team members.`)
      .default([]),
    venueName: z.string().trim().min(2, 'Name the venue.').max(R.venueMax),
    addressLine: optionalText(R.addressMax),
    place: z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
      label: z.string().trim().min(2, 'Pick the place on the map.').max(150),
      countryCode: optionalCountrySchema,
    }),
    startsAt: z.coerce.date('Choose when it starts.'),
    endsAt: z.coerce.date('Choose when it ends.'),
    timezone: timeZoneSchema.default('Asia/Kathmandu'),
    entryFeeMinor: z.coerce.number().int().min(0).max(100_000_000).default(0),
    currency: currencySchema.default('NPR'),
    feeNote: optionalText(R.feeNoteMax),
    capacity: z
      .union([z.literal(''), z.null(), z.coerce.number().int().min(1).max(R.maxCapacity)])
      .optional()
      .transform((v) => (v === '' || v === null ? undefined : v)),
    facilities: z
      .array(z.string().trim().min(1).max(R.facilityMax))
      .max(R.maxFacilities, `Add up to ${R.maxFacilities} facilities.`)
      .default([])
      .transform((list) => [...new Set(list)]),
    rules: optionalText(R.rulesMax),
    contactPhone: optionalPhone,
    contactEmail: optionalEmail,
    posterDocumentId: z
      .union([z.literal(''), z.null(), z.uuid()])
      .optional()
      .transform((v) => v || undefined),
    /** Host on behalf of an organization you manage. Empty: host it yourself. */
    organizationId: z
      .union([z.literal(''), z.null(), z.uuid()])
      .optional()
      .transform((v) => v || undefined),
    formFields: eventFormFieldsSchema,
  })
  .superRefine((v, ctx) => {
    if (v.endsAt < v.startsAt) {
      ctx.addIssue({ code: 'custom', path: ['endsAt'], message: 'It must end after it starts.' });
    } else if (v.endsAt.getTime() - v.startsAt.getTime() > R.maxDays * DAY_MS) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: `An event can last up to ${R.maxDays} days.`,
      });
    }
    if (v.startsAt.getTime() > Date.now() + R.maxDaysAhead * DAY_MS) {
      ctx.addIssue({
        code: 'custom',
        path: ['startsAt'],
        message: 'Plan events up to two years ahead.',
      });
    }
  });
export type EventInput = z.input<typeof eventInputSchema>;

/** Nearby events. Without a point, the soonest events anywhere. */
export const eventSearchSchema = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM).default(R.defaultRadiusKm),
  q: z.string().trim().max(100).optional(),
  type: z.enum(EVENT_TYPES).optional(),
  when: z.enum(EVENT_WHEN).default('upcoming'),
  free: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  sort: z.enum(['soonest', 'nearest', 'newest']).default('soonest'),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

/** Joining, Interested or Not interested, with the details the organizer asked for. */
export const eventResponseSchema = z.object({
  response: z.enum(EVENT_RESPONSES),
  fullName: optionalText(150),
  phone: optionalPhone,
  email: optionalEmail,
  answers: z.record(z.string(), z.unknown()).default({}),
});

export const eventCancelSchema = z.object({
  reason: z.string().trim().min(5, 'Tell people why it is cancelled.').max(500),
});

export const eventRegistrationSchema = z.object({ open: z.boolean() });

export const eventParticipantsQuerySchema = z.object({
  response: z.enum(EVENT_RESPONSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const eventCheckInSchema = z.object({ attended: z.boolean() });

export const eventCheckoutSchema = z.object({
  idempotencyKey: z.string().trim().min(8).max(100),
  /** The payer's currency; the fee is converted when a rate is known. */
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/)
    .optional(),
});

export const adminEventsQuerySchema = z.object({
  status: z.enum([...EVENT_STATUSES, 'ended']).optional(),
  q: z.string().trim().max(100).optional(),
  page: z.coerce.number().int().min(1).max(1000).default(1),
});

export const adminEventDecisionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'remove', 'restore']),
    reason: optionalText(500),
    /** On approve: trust this organizer, so their next events skip review. */
    verifyOrganizer: z.boolean().default(false),
  })
  .refine((v) => !['reject', 'remove'].includes(v.action) || Boolean(v.reason), {
    path: ['reason'],
    message: 'Tell the organizer why.',
  });

export const adminOrganizerDecisionSchema = z.object({
  action: z.enum(['verify', 'revoke']),
  note: optionalText(500),
});
