/**
 * Earn: short vertical videos ("reels"). Members watch, like, comment, repost
 * and share them; organizations run sponsored reels, and members collect
 * in-app points for watching those. Points have no cash value.
 */
export const EARN_RULES = {
  captionMax: 500,
  commentMax: 500,
  pageSize: 8,
  commentPageSize: 30,
  /** A sponsored reel must play this long, by the server's clock, before it pays. */
  adMinWatchMs: 10_000,
  /** Watch sessions older than this cannot be claimed. */
  viewTtlMs: 30 * 60 * 1000,
  /** Most points a member can collect in a day (UTC). */
  dailyPointsCap: 200,
  /** Points per sponsored view an organization can offer. */
  rewardPointsMin: 1,
  rewardPointsMax: 50,
  maxViewsMin: 10,
  maxViewsMax: 100_000,
  /** One sponsored reel after every this many regular ones. */
  adEvery: 4,
  shareMaxRecipients: 10,
  shareNoteMax: 200,
  /** Reels a member can post in a day. */
  reelsPerDay: 10,
  /** Open reports that hide a reel until a moderator looks. */
  autoHideReports: 3,
} as const;

export const REEL_REPORT_REASONS = [
  'spam',
  'nudity',
  'violence',
  'harassment',
  'scam',
  'copyright',
  'other',
] as const;
export type ReelReportReason = (typeof REEL_REPORT_REASONS)[number];

export const REEL_REPORT_LABELS: Record<ReelReportReason, string> = {
  spam: 'Spam or misleading',
  nudity: 'Nudity or sexual content',
  violence: 'Violence or dangerous acts',
  harassment: 'Harassment or hate',
  scam: 'Scam or fraud',
  copyright: 'Uses my work without permission',
  other: 'Something else',
};

export const AD_STATUSES = ['pending', 'active', 'paused', 'rejected', 'ended'] as const;
export type AdStatus = (typeof AD_STATUSES)[number];

export const AD_STATUS_LABELS: Record<AdStatus, string> = {
  pending: 'Waiting for review',
  active: 'Running',
  paused: 'Paused',
  rejected: 'Not approved',
  ended: 'Ended',
};

/** "1.2K", "3.4M": compact counts for the reel action rail. */
export function compactCount(n: number): string {
  if (n < 1000) return String(n);
  if (n < 1_000_000) return `${(n / 1000).toFixed(n < 10_000 ? 1 : 0).replace(/\.0$/, '')}K`;
  return `${(n / 1_000_000).toFixed(n < 10_000_000 ? 1 : 0).replace(/\.0$/, '')}M`;
}
