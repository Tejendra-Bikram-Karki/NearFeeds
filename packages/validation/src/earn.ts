import { listOrderSchema } from './common';
import { EARN_RULES as E, REEL_REPORT_REASONS } from '@nearfeeds/constants';
import { z } from 'zod';
import { optionalText } from './organizations';

/** Post a reel from an uploaded `reel_video` document. */
export const reelCreateSchema = z.object({
  videoDocumentId: z.uuid('Upload a video first.'),
  caption: optionalText(E.captionMax),
});
export type ReelCreateInput = z.input<typeof reelCreateSchema>;

export const reelFeedSchema = z.object({
  /** Opaque cursor from the previous page. */
  cursor: z.string().max(200).optional(),
  order: listOrderSchema,
});

export const reelCommentSchema = z.object({
  body: z.string().trim().min(1, 'Write a comment.').max(E.commentMax),
});

export const reelCommentsQuerySchema = z.object({
  before: z.uuid().optional(),
});

export const reelShareSchema = z.object({
  userIds: z
    .array(z.uuid())
    .min(1, 'Pick at least one person.')
    .max(E.shareMaxRecipients, `Share with up to ${E.shareMaxRecipients} people at a time.`),
  note: optionalText(E.shareNoteMax),
});

export const reelReportSchema = z.object({
  reason: z.enum(REEL_REPORT_REASONS),
  details: optionalText(1000),
});

export const reelViewCompleteSchema = z.object({
  /** How long the browser says it played, for analytics; never trusted for rewards. */
  watchedMs: z.number().int().min(0).max(3_600_000).optional(),
});

/** An organization's sponsored reel. */
export const adCreateSchema = z.object({
  videoDocumentId: z.uuid('Upload a video first.'),
  caption: optionalText(E.captionMax),
  linkUrl: z
    .url({ protocol: /^https?$/, message: 'Enter a full web address starting with https://' })
    .max(500)
    .optional()
    .or(z.literal('').transform(() => undefined)),
  linkLabel: optionalText(40),
  rewardPoints: z.coerce
    .number()
    .int()
    .min(E.rewardPointsMin)
    .max(E.rewardPointsMax, `Offer at most ${E.rewardPointsMax} points a view.`),
  maxViews: z.coerce.number().int().min(E.maxViewsMin).max(E.maxViewsMax),
});
export type AdCreateInput = z.input<typeof adCreateSchema>;

export const adStatusSchema = z.object({ status: z.enum(['active', 'paused', 'ended']) });

export const adminAdsQuerySchema = z.object({
  status: z.enum(['pending', 'active', 'paused', 'rejected', 'ended', 'all']).default('pending'),
});

export const adminAdDecisionSchema = z.object({
  decision: z.enum(['approve', 'reject']),
  note: optionalText(500),
});

export const adminReelDecisionSchema = z.object({
  decision: z.enum(['remove', 'restore', 'dismiss']),
  note: optionalText(500),
});

export const adminPointsAdjustSchema = z.object({
  delta: z.coerce
    .number()
    .int()
    .min(-100_000)
    .max(100_000)
    .refine((n) => n !== 0, 'Enter a number other than zero.'),
  note: z.string().trim().min(3, 'Say why.').max(300),
});
