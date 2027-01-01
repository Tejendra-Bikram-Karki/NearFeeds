/** BullMQ queue names. One place so the API and worker never drift. */
export const QUEUES = {
  SYSTEM: 'system',
  NOTIFICATIONS: 'notifications',
  JOB_IMPORT: 'job-import',
} as const;

/** Redis key the worker refreshes so the API can report worker liveness. */
export const WORKER_HEARTBEAT_KEY = 'nearfeeds:worker:heartbeat';
export const WORKER_HEARTBEAT_INTERVAL_MS = 15_000;
/** Heartbeats older than this mean the worker is considered down. */
export const WORKER_HEARTBEAT_STALE_MS = 60_000;

/** How often the worker checks whether a job import is due. */
export const JOB_IMPORT_CHECK_INTERVAL_MS = 60_000;
