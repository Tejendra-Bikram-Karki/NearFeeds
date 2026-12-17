import {
  LISTING_STATUSES,
  MANAGE_ACTIONS_NEEDING_REASON,
  MANAGE_BULK_MAX,
  MODERATION_CRITERIA,
  PLATFORM_PERMISSIONS,
  REPORT_ACTIONS,
  REPORT_REASONS,
  REPORT_STATUSES,
  REPORT_TARGETS,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { optionalText } from './organizations';

/** The admin job and listing lists: any status, a search, and a sector for listings. */
export const adminContentQuerySchema = z.object({
  status: z.enum([...LISTING_STATUSES, 'expired', 'reported', 'promoted', 'all']).optional(),
  q: z.string().trim().max(100).optional(),
  sector: z.string().trim().max(50).optional(),
  organizationId: z.uuid().optional(),
});
export type AdminContentQuery = z.output<typeof adminContentQuerySchema>;

/**
 * Everything a moderator can do to a job or listing. "take_down" and "decline"
 * send it back to the owner with a reason; "remove" hides it for good until an
 * admin restores it; "delete" erases it (only when it has no applications).
 */
export const ADMIN_LISTING_ACTIONS = [
  'approve',
  'decline',
  'take_down',
  'republish',
  'pause',
  'resume',
  'close',
  'remove',
  'restore',
  'extend',
  'promote',
  'unpromote',
  'delete',
] as const;
export type AdminListingAction = (typeof ADMIN_LISTING_ACTIONS)[number];

export const adminListingActionSchema = z
  .object({
    action: z.enum(ADMIN_LISTING_ACTIONS),
    reason: optionalText(1000),
    /** extend and promote: how many days. */
    days: z.coerce.number().int().min(1).max(365).optional(),
    tier: z.enum(['featured', 'premium']).optional(),
    notifyOwner: z.boolean().default(true),
  })
  .superRefine((v, ctx) => {
    if (['decline', 'take_down', 'remove'].includes(v.action) && (v.reason?.length ?? 0) < 3) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give the owner a reason so they know what to fix.',
      });
    }
    if ((v.action === 'extend' || v.action === 'promote') && !v.days) {
      ctx.addIssue({ code: 'custom', path: ['days'], message: 'Choose how many days.' });
    }
  });
export type AdminListingActionInput = z.output<typeof adminListingActionSchema>;

/** An admin's edit of a job's or listing's shared text. */
export const adminListingEditSchema = z
  .object({
    title: z.string().trim().min(3).max(150).optional(),
    description: z.string().trim().min(10).max(10_000).optional(),
    categoryId: z.uuid().nullable().optional(),
    expiresAt: z.coerce.date().optional(),
    note: optionalText(500),
  })
  .refine(
    (v) => [v.title, v.description, v.categoryId, v.expiresAt].some((x) => x !== undefined),
    'Change at least one field.',
  );
export type AdminListingEditInput = z.output<typeof adminListingEditSchema>;

/** Admin actions on a sponsored ad in any state. */
export const adminAdActionSchema = z
  .object({
    action: z.enum(['approve', 'reject', 'pause', 'resume', 'end', 'remove', 'update']),
    note: optionalText(500),
    rewardPoints: z.coerce.number().int().min(1).max(1000).optional(),
    maxViews: z.coerce.number().int().min(1).max(10_000_000).optional(),
  })
  .refine((v) => v.action !== 'reject' || (v.note?.length ?? 0) >= 3, {
    path: ['note'],
    message: 'Tell the organization why.',
  });
export type AdminAdActionInput = z.output<typeof adminAdActionSchema>;

/** Anyone signed in reporting a job, listing, organization, person, post or reel. */
export const contentReportSchema = z.object({
  targetType: z.enum(REPORT_TARGETS),
  targetId: z.uuid(),
  reason: z.enum(REPORT_REASONS),
  details: optionalText(1000),
});
export type ContentReportInput = z.output<typeof contentReportSchema>;

export const adminReportsQuerySchema = z.object({
  status: z.enum([...REPORT_STATUSES, 'all']).default('open'),
  targetType: z.enum(REPORT_TARGETS).optional(),
  reason: z.enum(REPORT_REASONS).optional(),
});

/** A moderator's decision on every open report about one thing. */
export const reportDecisionSchema = z
  .object({
    targetType: z.enum(REPORT_TARGETS),
    targetId: z.uuid(),
    decision: z.enum(['accept', 'reject']),
    action: z.enum(REPORT_ACTIONS).default('none'),
    criteria: z.array(z.enum(MODERATION_CRITERIA)).max(MODERATION_CRITERIA.length).default([]),
    note: optionalText(1000),
  })
  .superRefine((v, ctx) => {
    if (v.decision === 'accept' && v.criteria.length === 0) {
      ctx.addIssue({
        code: 'custom',
        path: ['criteria'],
        message: 'Tick at least one rule that was broken.',
      });
    }
    if (v.decision === 'accept' && v.action !== 'none' && (v.note?.length ?? 0) < 3) {
      ctx.addIssue({ code: 'custom', path: ['note'], message: 'Tell the owner why.' });
    }
  });
export type ReportDecisionInput = z.output<typeof reportDecisionSchema>;

const permissionKeys = Object.values(PLATFORM_PERMISSIONS) as [string, ...string[]];

/** A custom platform role: a named set of permissions. */
export const platformRoleSchema = z.object({
  key: z
    .string()
    .trim()
    .regex(/^[a-z][a-z0-9_]{2,48}$/, 'Use 3 to 49 lowercase letters, digits or _.'),
  name: z.string().trim().min(2).max(100),
  description: z.string().trim().max(300).default(''),
  permissions: z.array(z.enum(permissionKeys)).min(1, 'Pick at least one permission.'),
});
export const platformRoleUpdateSchema = platformRoleSchema.omit({ key: true }).partial();

/** Give someone a staff role by their email address. */
export const staffInviteSchema = z.object({
  email: z.email('Enter the email address of their NearFeeds account.').trim().toLowerCase(),
  roleKey: z.string().trim().min(2).max(50),
  confirmPassword: z.string().max(200).optional(),
});

/** A change to one system setting. Charging switches need an authenticator code. */
export const settingUpdateSchema = z.object({
  value: z.union([z.boolean(), z.number(), z.string().max(2000), z.array(z.string().max(100))]),
  mfaCode: z.string().trim().max(40).optional(),
  confirm: z.string().trim().max(40).optional(),
});

export const featureFlagUpdateSchema = z.object({ enabled: z.boolean() });

export const cmsPageSchema = z.object({
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9][a-z0-9-]{0,78}[a-z0-9]$/, 'Use lowercase letters, digits and dashes.'),
  title: z.string().trim().min(2).max(150),
  body: z.string().max(50_000),
  metaDescription: optionalText(300),
  isPublished: z.boolean().default(false),
  showInFooter: z.boolean().default(true),
  sortOrder: z.coerce.number().int().min(0).max(10_000).default(100),
});
export type CmsPageInput = z.output<typeof cmsPageSchema>;

export const adminRevokeSessionsSchema = z.object({ reason: optionalText(300) });

/** A page of one kind of content in the Super Admin's bulk manager. */
export const adminManageQuerySchema = z.object({
  status: z.string().trim().max(30).optional(),
  q: z.string().trim().max(100).optional(),
  /** Id of the last row already shown; the next page starts after it. */
  cursor: z.uuid().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type AdminManageQuery = z.output<typeof adminManageQuerySchema>;

/** One action on up to MANAGE_BULK_MAX items of one kind. */
export const adminBulkActionSchema = z
  .object({
    ids: z
      .array(z.uuid())
      .min(1, 'Pick at least one item.')
      .max(MANAGE_BULK_MAX, `Pick at most ${MANAGE_BULK_MAX} items at a time.`)
      .transform((ids) => [...new Set(ids)]),
    action: z.string().trim().min(1).max(30),
    reason: optionalText(500),
  })
  .superRefine((v, ctx) => {
    if (
      (MANAGE_ACTIONS_NEEDING_REASON as readonly string[]).includes(v.action) &&
      (v.reason?.length ?? 0) < 3
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['reason'],
        message: 'Give a reason; the people affected are told why.',
      });
    }
  });
export type AdminBulkActionInput = z.output<typeof adminBulkActionSchema>;

/** A Super Admin's correction of a post's text, a reel's caption or a walker's bio. */
export const adminManageEditSchema = z.object({
  text: z.string().trim().max(3000),
});
