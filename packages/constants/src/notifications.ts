/** What a notification is about. Stored as text so new types need no migration. */
export const NOTIFICATION_TYPES = {
  MESSAGE_REQUEST: 'message.request',
  APPLICATION_RECEIVED: 'application.received',
  APPLICATION_STATUS: 'application.status',
  APPLICATION_ASSIGNED: 'application.assigned',
  APPLICATION_WITHDRAWN: 'application.withdrawn',
  INTERVIEW_SCHEDULED: 'interview.scheduled',
  INTERVIEW_CANCELLED: 'interview.cancelled',
  INTERVIEW_FEEDBACK: 'interview.feedback',
  POST_COMMENT: 'post.comment',
  POST_MENTION: 'post.mention',
  POST_REPOST: 'post.repost',
  POST_REMOVED: 'post.removed',
  WALK_INVITE: 'walk.invite',
  WALK_ACCEPTED: 'walk.accepted',
  REEL_COMMENT: 'reel.comment',
  AD_REVIEWED: 'reel.ad_reviewed',
  LISTING_MODERATED: 'listing.moderated',
  EVENT_REVIEWED: 'event.reviewed',
  EVENT_RESPONSE: 'event.response',
  EVENT_CANCELLED: 'event.cancelled',
  REPORT_DECIDED: 'report.decided',
  PAYMENT_RECEIVED: 'billing.payment_received',
  PAYMENT_REJECTED: 'billing.payment_rejected',
  PAYMENT_REFUNDED: 'billing.payment_refunded',
  PREMIUM_JOB_NEARBY: 'job.premium_nearby',
} as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

/** The worker looks for emails to send this often. */
export const NOTIFICATION_DISPATCH_INTERVAL_MS = 5_000;
/** Emails claimed per run. */
export const NOTIFICATION_DISPATCH_BATCH = 50;
/** After this many failed attempts an email is marked failed. */
export const NOTIFICATION_EMAIL_MAX_ATTEMPTS = 5;
