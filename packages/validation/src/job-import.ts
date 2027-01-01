import { isCountryCode, JOB_IMPORT_FEEDS_MAX, JOB_IMPORT_HOURS } from '@nearfeeds/constants';
import { z } from 'zod';

const when = z
  .union([z.literal(''), z.null(), z.iso.datetime({ offset: true })])
  .default(null)
  .transform((v) => (v ? new Date(v).toISOString() : null));

export const jobImportFeedSchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().trim().min(2, 'Name the site, as visitors will see it.').max(80),
  url: z.url({ protocol: /^https$/, message: 'Use an https:// address.' }).max(500),
  enabled: z.boolean().default(true),
  /** The site agreed that NearFeeds may show its jobs. */
  permission: z.literal(true, 'Confirm that this site allows NearFeeds to show its jobs.'),
});

/** What the admin sets on the Job import page, stored as one setting. */
export const jobImportConfigSchema = z
  .object({
    enabled: z.boolean().default(false),
    startsAt: when,
    endsAt: when,
    everyHours: z
      .number()
      .refine((n) => (JOB_IMPORT_HOURS as readonly number[]).includes(n), 'Choose 6, 12 or 24.')
      .default(24),
    maxPerSource: z.number().int().min(10).max(200).default(60),
    country: z
      .string()
      .toUpperCase()
      .refine((c) => isCountryCode(c), 'Choose a country.')
      .default('NP'),
    himalayas: z.object({ enabled: z.boolean().default(true) }).prefault({}),
    reliefweb: z
      .object({
        enabled: z.boolean().default(false),
        /** ReliefWeb approves each app by name before it may use the API. */
        appName: z.string().trim().max(100).default(''),
      })
      .prefault({}),
    feeds: z.array(jobImportFeedSchema).max(JOB_IMPORT_FEEDS_MAX).default([]),
  })
  .superRefine((c, ctx) => {
    if (c.startsAt && c.endsAt && c.startsAt >= c.endsAt) {
      ctx.addIssue({
        code: 'custom',
        path: ['endsAt'],
        message: 'The stop time must be after the start time.',
      });
    }
    if (c.reliefweb.enabled && !c.reliefweb.appName) {
      ctx.addIssue({
        code: 'custom',
        path: ['reliefweb', 'appName'],
        message: 'Enter the app name ReliefWeb approved.',
      });
    }
    if (new Set(c.feeds.map((f) => f.id)).size !== c.feeds.length) {
      ctx.addIssue({ code: 'custom', path: ['feeds'], message: 'Two feeds share an id.' });
    }
  });
export type JobImportConfig = z.output<typeof jobImportConfigSchema>;

/** The stored config, or the defaults (off) when nothing valid is stored. */
export function readJobImportConfig(stored: unknown): JobImportConfig {
  const parsed = jobImportConfigSchema.safeParse(stored ?? {});
  return parsed.success ? parsed.data : jobImportConfigSchema.parse({});
}
