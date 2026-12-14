import { MESSAGE_BODY_MAX } from '@nearfeeds/constants';
import { z } from 'zod';

const body = z
  .string()
  .trim()
  .min(1, 'Write a message first.')
  .max(MESSAGE_BODY_MAX, `Keep messages under ${MESSAGE_BODY_MAX} characters.`);

export const messageSendSchema = z.object({ body });

/** Starting (or continuing) a conversation with someone. */
export const conversationStartSchema = z.object({ userId: z.uuid(), body });

export const conversationListSchema = z.object({
  box: z.enum(['inbox', 'requests']).default('inbox'),
});

export const messagesQuerySchema = z.object({
  /** Newer than this message id (polling). */
  after: z.uuid().optional(),
  /** Older than this message id (scrolling back). */
  before: z.uuid().optional(),
});

export const blockSchema = z.object({ userId: z.uuid() });
