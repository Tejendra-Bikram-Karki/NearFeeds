import { describe, expect, it, vi } from 'vitest';
import { fetchPlatformStatus } from './api-status';

const ready = {
  data: {
    status: 'degraded',
    checks: {
      database: { status: 'up', postgis: '3.7.0' },
      redis: { status: 'up' },
      worker: { status: 'down' },
    },
  },
};

describe('fetchPlatformStatus', () => {
  it('parses the readiness report', async () => {
    const fetchImpl = vi.fn().mockResolvedValue(new Response(JSON.stringify(ready)));
    const status = await fetchPlatformStatus('http://api.test/api/v1/', fetchImpl);
    expect(fetchImpl).toHaveBeenCalledWith(
      'http://api.test/api/v1/health/ready',
      expect.any(Object),
    );
    expect(status.state).toBe('degraded');
  });

  it('reports unreachable when the API is down or answers garbage', async () => {
    expect(
      await fetchPlatformStatus('http://api.test', vi.fn().mockRejectedValue(new Error('x'))),
    ).toEqual({
      state: 'unreachable',
    });
    expect(
      await fetchPlatformStatus(
        'http://api.test',
        vi.fn().mockResolvedValue(new Response('{"nope":1}')),
      ),
    ).toEqual({ state: 'unreachable' });
    expect(await fetchPlatformStatus(undefined)).toEqual({ state: 'unreachable' });
  });
});
