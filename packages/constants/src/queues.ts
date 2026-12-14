/** BullMQ queue names. One place so the API and worker never drift. */
export const QUEUES = {
  SYSTEM: 'system',
  NOTIFICATIONS: 'notifications',
} as const;

export type QueueName = (typeof QUEUES)[keyof typeof QUEUES];

/** Redis key the worker refreshes so the API can report worker liveness. */
export const WORKER_HEARTBEAT_KEY = 'nearfeeds:worker:heartbeat';
export const WORKER_HEARTBEAT_INTERVAL_MS = 15_000;
/** Heartbeats older than this mean the worker is considered down. */
export const WORKER_HEARTBEAT_STALE_MS = 60_000;
