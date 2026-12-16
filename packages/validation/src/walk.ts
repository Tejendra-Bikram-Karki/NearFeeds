import {
  ageOn,
  WALK_PACES,
  WALK_PURPOSES,
  WALK_REPORT_REASONS,
  WALK_RULES as W,
  WALK_TIMES,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { optionalCountrySchema } from './common';
import { optionalText } from './organizations';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.');

/** Join or update Walk Together. The area is snapped to ~1 km on the server. */
export const walkProfileSchema = z.object({
  birthDate: isoDate.refine((d) => {
    const date = new Date(`${d}T00:00:00Z`);
    return !Number.isNaN(date.getTime()) && ageOn(date) >= W.minAge && ageOn(date) <= 120;
  }, `Walk Together is for adults aged ${W.minAge} and over.`),
  bio: optionalText(W.bioMax),
  paces: z.array(z.enum(WALK_PACES)).min(1, 'Pick at least one pace.').max(WALK_PACES.length),
  times: z.array(z.enum(WALK_TIMES)).min(1, 'Pick when you like to walk.').max(WALK_TIMES.length),
  purposes: z.array(z.enum(WALK_PURPOSES)).max(WALK_PURPOSES.length).default([]),
  area: z.object({
    lat: z.number().min(-90).max(90),
    lng: z.number().min(-180).max(180),
    label: z.string().trim().min(2, 'Name your area.').max(150),
    countryCode: optionalCountrySchema,
  }),
  /** Must be true: the person read the safety tips. */
  safetyAccepted: z.literal(true, 'Read and accept the safety tips to join.'),
});
export type WalkProfileInput = z.input<typeof walkProfileSchema>;

export const walkStatusSchema = z.object({ status: z.enum(['active', 'paused']) });

export const walkNearbySchema = z.object({
  radiusKm: z.coerce
    .number()
    .refine((n) => (W.radiusKmOptions as readonly number[]).includes(n), 'Choose a distance.')
    .default(W.defaultRadiusKm),
  pace: z.enum(WALK_PACES).optional(),
  time: z.enum(WALK_TIMES).optional(),
  purpose: z.enum(WALK_PURPOSES).optional(),
  /** Recently active walkers first (default) or the closest first. */
  sort: z.enum(['newest', 'nearest']).default('newest'),
});

export const walkInviteSchema = z.object({
  walkerId: z.uuid(),
  message: optionalText(W.inviteMessageMax),
});

export const walkInviteActionSchema = z.object({ action: z.enum(['accept', 'decline', 'cancel']) });

export const walkReportSchema = z.object({
  walkerId: z.uuid(),
  reason: z.enum(WALK_REPORT_REASONS),
  details: optionalText(1000),
  /** Also block them (default yes): they disappear from each other's lists. */
  block: z.boolean().default(true),
});

export const walkBlockSchema = z.object({ walkerId: z.uuid() });

export const adminWalkReportsQuerySchema = z.object({
  status: z.enum(['open', 'actioned', 'dismissed']).default('open'),
});

export const adminWalkDecisionSchema = z.object({
  action: z.enum(['dismiss', 'suspend', 'restore']),
  reason: optionalText(300),
});
