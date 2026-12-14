import {
  COMMENT_BODY_MAX,
  POST_BODY_MAX,
  POST_KINDS,
  POST_REPORT_REASON_MAX,
  REACTION_TYPES,
} from '@nearfeeds/constants';
import { z } from 'zod';

const body = (max: number, what: string) =>
  z
    .string()
    .trim()
    .min(1, `Write your ${what} first.`)
    .max(max, `Keep your ${what} under ${max} characters.`);

/** A new feed post, pinned to a named place (never an exact location). */
export const postCreateSchema = z.object({
  kind: z.enum(POST_KINDS),
  body: body(POST_BODY_MAX, 'post'),
  localityId: z.uuid('Choose the area this post is about.'),
});
export type PostCreateInput = z.output<typeof postCreateSchema>;

const coord = (min: number, max: number) => z.coerce.number().min(min).max(max);

/** Reading the feed around a place. No radius means all of Nepal. */
export const feedQuerySchema = z.object({
  lat: coord(26, 31).optional(),
  lng: coord(80, 89).optional(),
  radiusKm: z.coerce.number().int().min(1).max(200).optional(),
  kind: z.enum(POST_KINDS).optional(),
  /** Only posts by this person (their profile tab). */
  authorId: z.uuid().optional(),
  /** Cursor: the last post id of the previous page. */
  before: z.uuid().optional(),
});
export type FeedQuery = z.output<typeof feedQuerySchema>;

export const reactionSchema = z.object({ type: z.enum(REACTION_TYPES) });

export const commentCreateSchema = z.object({ body: body(COMMENT_BODY_MAX, 'comment') });

export const postReportSchema = z.object({
  reason: z
    .string()
    .trim()
    .min(3, 'Tell us briefly what is wrong.')
    .max(POST_REPORT_REASON_MAX, `Keep it under ${POST_REPORT_REASON_MAX} characters.`),
});

/** A moderator's decision on a reported post. Removing needs a reason the author will see. */
export const postDecisionSchema = z
  .object({
    action: z.enum(['remove', 'keep']),
    reason: z.string().trim().max(POST_REPORT_REASON_MAX).optional(),
  })
  .refine((v) => v.action === 'keep' || (v.reason?.length ?? 0) >= 3, {
    message: 'Give the author a reason for removing the post.',
    path: ['reason'],
  });
export type PostDecisionInput = z.output<typeof postDecisionSchema>;

export const postReportsQuerySchema = z.object({
  status: z.enum(['open', 'resolved']).default('open'),
});
