import type { Request, Response } from 'express';
import { describe, expect, it, vi } from 'vitest';
import { floodGuard } from './flood-guard';

function call(guard: ReturnType<typeof floodGuard>, ip: string, proxied = true): number {
  let status = 200;
  const res = {
    status: (s: number) => ((status = s), res),
    set: () => res,
    type: () => res,
    json: () => res,
  };
  const req = { ip, path: '/x', headers: proxied ? { 'x-forwarded-for': ip } : {} };
  guard(req as unknown as Request, res as unknown as Response, vi.fn());
  return status;
}

describe('floodGuard', () => {
  it('blocks only the address that goes over, until the next minute', () => {
    let at = 0;
    const guard = floodGuard(2, () => at);
    expect([1, 2, 3].map(() => call(guard, '198.51.100.1'))).toEqual([200, 200, 429]);
    expect(call(guard, '198.51.100.2')).toBe(200);
    at = 60_000;
    expect(call(guard, '198.51.100.1')).toBe(200);
  });

  it('never counts the site rendering its own pages', () => {
    const guard = floodGuard(1);
    expect([1, 2, 3].map(() => call(guard, '172.18.0.5', false))).toEqual([200, 200, 200]);
  });
});
