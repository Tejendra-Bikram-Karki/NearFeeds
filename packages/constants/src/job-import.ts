/**
 * Jobs brought in from other sites. Only sources that allow reuse are built in;
 * portals such as Merojob and Kumari Job forbid copying, so they are added as
 * partner feeds once they agree.
 */

/** ops.system_settings keys. The admin page owns them, not the general settings page. */
export const JOB_IMPORT_KEYS = {
  CONFIG: 'job_import.config',
  /** Written by the API when an admin presses "Import now". */
  REQUESTED_AT: 'job_import.requested_at',
  /** Written by the worker after each run. */
  STATUS: 'job_import.status',
} as const;
export const JOB_IMPORT_KEY_PREFIX = 'job_import.';

/** The organization that holds imported jobs. */
export const JOB_IMPORT_ORG_SLUG = 'nearfeeds-job-board';

/**
 * An imported job leaves the site this long after it was last seen at its
 * source, so stopping imports (or a source going away) never leaves dead jobs up.
 */
export const JOB_IMPORT_KEEP_DAYS = 3;
export const JOB_IMPORT_HOURS = [6, 12, 24] as const;
export const JOB_IMPORT_FEEDS_MAX = 10;

export interface JobImportSourceResult {
  source: string;
  name: string;
  ok: boolean;
  /** Why it failed, in plain words. */
  message: string | null;
  found: number;
  added: number;
  refreshed: number;
  closed: number;
  skipped: number;
}

export interface JobImportStatus {
  startedAt: string;
  finishedAt: string;
  results: JobImportSourceResult[];
}

export type JobImportState = 'off' | 'scheduled' | 'on' | 'ended';

/** Whether imports run now, given the switch and the optional start and stop times. */
export function jobImportState(
  config: { enabled: boolean; startsAt: string | null; endsAt: string | null },
  now = new Date(),
): JobImportState {
  if (!config.enabled) return 'off';
  if (config.endsAt && new Date(config.endsAt) <= now) return 'ended';
  if (config.startsAt && new Date(config.startsAt) > now) return 'scheduled';
  return 'on';
}
