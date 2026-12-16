import { listOrderSchema } from './common';
import {
  COMMENT_BODY_MAX,
  POST_BODY_MAX,
  POST_IMAGES_MAX,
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
export const postCreateSchema = z
  .object({
    kind: z.enum(POST_KINDS),
    body: z
      .string()
      .trim()
      .max(POST_BODY_MAX, `Keep your post under ${POST_BODY_MAX} characters.`)
      .default(''),
    localityId: z.uuid('Choose the area this post is about.'),
    /** Uploaded `post_image` documents, in display order. */
    imageIds: z
      .array(z.uuid())
      .max(POST_IMAGES_MAX, `Add up to ${POST_IMAGES_MAX} photos.`)
      .refine((ids) => new Set(ids).size === ids.length, 'Each photo can be added once.')
      .default([]),
    /** Sharing someone's post, with optional thoughts in body. */
    repostOfId: z.uuid().optional(),
  })
  .refine((p) => p.body.length > 0 || p.imageIds.length > 0 || p.repostOfId, {
    path: ['body'],
    message: 'Write your post first.',
  });
export type PostCreateInput = z.output<typeof postCreateSchema>;

const coord = (min: number, max: number) => z.coerce.number().min(min).max(max);

/** Reading the feed around a place. No radius means everywhere. */
export const feedQuerySchema = z.object({
  lat: coord(-90, 90).optional(),
  lng: coord(-180, 180).optional(),
  radiusKm: z.coerce.number().int().min(1).max(200).optional(),
  kind: z.enum(POST_KINDS).optional(),
  /** Only posts by this person (their profile tab). */
  authorId: z.uuid().optional(),
  /** Cursor: the last post id of the previous page (whichever way the list runs). */
  before: z.uuid().optional(),
  order: listOrderSchema,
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

/** Finding people to @mention or message. */
export const peopleSuggestSchema = z.object({
  q: z.string().trim().max(100).default(''),
});
