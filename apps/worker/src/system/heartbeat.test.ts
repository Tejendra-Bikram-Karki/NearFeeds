import { WORKER_HEARTBEAT_KEY, WORKER_HEARTBEAT_STALE_MS } from '@nearfeeds/constants';
import { describe, expect, it, vi } from 'vitest';
import { writeHeartbeat } from './heartbeat';

describe('writeHeartbeat', () => {
  it('stores the timestamp with an expiry longer than the stale window', async () => {
    const set = vi.fn().mockResolvedValue('OK');
    await writeHeartbeat({ set }, 1_700_000_000_000);
    expect(set).toHaveBeenCalledWith(
      WORKER_HEARTBEAT_KEY,
      '1700000000000',
      'PX',
      WORKER_HEARTBEAT_STALE_MS * 2,
    );
  });
});
