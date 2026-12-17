/**
 * The Super Admin's bulk manager: what kinds of content it covers and what can be
 * done to many items at once. Every action is also audited one item at a time.
 */
export const MANAGE_TYPES = ['job', 'listing', 'post', 'walker', 'reel'] as const;
export type ManageType = (typeof MANAGE_TYPES)[number];

export const MANAGE_BULK_MAX = 100;

export const MANAGE_ACTIONS = {
  job: ['approve', 'pause', 'resume', 'close', 'remove', 'restore', 'delete'],
  listing: ['approve', 'pause', 'resume', 'close', 'remove', 'restore', 'delete'],
  post: ['remove', 'restore', 'delete'],
  walker: ['suspend', 'restore', 'delete'],
  reel: ['remove', 'restore', 'delete'],
} as const satisfies Record<ManageType, readonly string[]>;

export type ManageAction = (typeof MANAGE_ACTIONS)[ManageType][number];

/** Actions that tell the owner why, so a reason is required. */
export const MANAGE_ACTIONS_NEEDING_REASON: readonly ManageAction[] = ['remove', 'suspend'];

/** Status filters each list offers (besides "all"). */
export const MANAGE_STATUSES = {
  job: ['pending_approval', 'published', 'paused', 'closed', 'removed', 'draft'],
  listing: ['pending_approval', 'published', 'paused', 'closed', 'removed', 'draft'],
  post: ['published', 'removed'],
  walker: ['active', 'paused', 'suspended'],
  reel: ['published', 'hidden', 'removed'],
} as const satisfies Record<ManageType, readonly string[]>;
