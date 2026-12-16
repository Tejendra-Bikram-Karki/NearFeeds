/**
 * Reports anyone can file on jobs, listings, organizations and people, and
 * the policy criteria moderators record when they decide (SRS 37: ways to
 * report discriminatory listings).
 */
export const REPORT_TARGETS = ['job', 'listing', 'organization', 'user', 'post', 'reel'] as const;
export type ReportTarget = (typeof REPORT_TARGETS)[number];

export const REPORT_TARGET_LABELS: Record<ReportTarget, string> = {
  job: 'Job',
  listing: 'Listing',
  organization: 'Organization',
  user: 'Person',
  post: 'Feed post',
  reel: 'Reel',
};

export const REPORT_REASONS = [
  'scam',
  'discriminatory',
  'misleading',
  'spam',
  'offensive',
  'prohibited',
  'duplicate',
  'wrong_category',
  'no_longer_available',
  'privacy',
  'other',
] as const;
export type ReportReason = (typeof REPORT_REASONS)[number];

export const REPORT_REASON_LABELS: Record<ReportReason, string> = {
  scam: 'Scam, fraud or asks for money',
  discriminatory: 'Discriminates (gender, caste, religion, age and so on)',
  misleading: 'False or misleading details',
  spam: 'Spam or advertising',
  offensive: 'Offensive, hateful or adult content',
  prohibited: 'Illegal or prohibited goods or work',
  duplicate: 'Posted more than once',
  wrong_category: 'In the wrong category or place',
  no_longer_available: 'No longer available or filled',
  privacy: 'Shares private information',
  other: 'Something else',
};

export const REPORT_STATUSES = ['open', 'accepted', 'rejected'] as const;
export type ReportStatus = (typeof REPORT_STATUSES)[number];

export const REPORT_STATUS_LABELS: Record<ReportStatus, string> = {
  open: 'Open',
  accepted: 'Accepted',
  rejected: 'Rejected',
};

/** What a moderator did when accepting a report. */
export const REPORT_ACTIONS = [
  'none',
  'take_down',
  'remove',
  'pause',
  'suspend_owner',
  'warn_owner',
] as const;
export type ReportAction = (typeof REPORT_ACTIONS)[number];

export const REPORT_ACTION_LABELS: Record<ReportAction, string> = {
  none: 'No change, note only',
  take_down: 'Take down (owner can fix and resend)',
  remove: 'Remove (hidden for good, admin can restore)',
  pause: 'Pause until the owner checks it',
  suspend_owner: 'Suspend the owner',
  warn_owner: 'Warn the owner',
};

/**
 * Policy criteria a moderator ticks when deciding, so decisions are explained
 * and consistent. "criteria met" means the content broke that rule.
 */
export const MODERATION_CRITERIA = [
  'asks_fee_from_applicant',
  'fake_or_unverifiable_employer',
  'discriminatory_requirement',
  'salary_or_price_misleading',
  'contact_outside_platform_scam',
  'adult_or_offensive',
  'illegal_goods_or_work',
  'duplicate_post',
  'wrong_location',
  'expired_or_filled',
  'personal_data_exposed',
  'copyright',
] as const;
export type ModerationCriterion = (typeof MODERATION_CRITERIA)[number];

export const MODERATION_CRITERIA_LABELS: Record<ModerationCriterion, string> = {
  asks_fee_from_applicant: 'Asks applicants or customers for a fee up front',
  fake_or_unverifiable_employer: 'Fake or unverifiable business',
  discriminatory_requirement: 'Discriminatory requirement',
  salary_or_price_misleading: 'Misleading salary or price',
  contact_outside_platform_scam: 'Pushes to pay or chat outside NearFeeds',
  adult_or_offensive: 'Adult, hateful or offensive',
  illegal_goods_or_work: 'Illegal goods, services or work',
  duplicate_post: 'Duplicate',
  wrong_location: 'Wrong place or category',
  expired_or_filled: 'Expired, filled or closed',
  personal_data_exposed: 'Exposes personal data',
  copyright: 'Copies someone else’s work',
};

/** Open reports from this many different people pause a job or listing until a moderator looks. */
export const REPORT_AUTO_PAUSE_THRESHOLD = 3;
