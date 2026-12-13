import { WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_STALE_MS } from '@nearfeeds/constants';

/** The subset of the Redis client the heartbeat needs, so it is easy to test. */
export interface HeartbeatStore {
  set(key: string, value: string, mode: 'PX', ttlMs: number): Promise<unknown>;
}

/**
 * Records that the worker is alive and processing jobs. The key expires on its
 * own, so a crashed worker shows as down in the API readiness report.
 */
export async function writeHeartbeat(
  store: HeartbeatStore,
  now: number = Date.now(),
): Promise<void> {
  await store.set(WORKER_HEARTBEAT_KEY, String(now), 'PX', WORKER_HEARTBEAT_STALE_MS * 2);
}
