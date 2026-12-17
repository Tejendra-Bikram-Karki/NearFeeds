import { z } from 'zod';

const checkSchema = z.object({ status: z.enum(['up', 'down']) }).loose();

export const readinessSchema = z.object({
  data: z.object({
    status: z.enum(['ok', 'degraded', 'down']),
    checks: z.object({ database: checkSchema, redis: checkSchema, worker: checkSchema }),
  }),
});

export type PlatformStatus =
  | { state: 'ok' | 'degraded' | 'down'; checks: z.infer<typeof readinessSchema>['data']['checks'] }
  | { state: 'unreachable' };

/**
 * Asks the API how its dependencies are doing. Runs on the server only, and
 * never throws: an unreachable API is a normal state to display.
 */
export async function fetchPlatformStatus(
  apiBaseUrl: string | undefined,
  fetchImpl: typeof fetch = fetch,
): Promise<PlatformStatus> {
  if (!apiBaseUrl) return { state: 'unreachable' };
  // Two tries with a generous timeout: the first check after a restart can be slow,
  // and one slow answer is not an outage.
  for (const timeoutMs of [5_000, 5_000]) {
    try {
      const res = await fetchImpl(`${apiBaseUrl.replace(/\/$/, '')}/health/ready`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(timeoutMs),
      });
      const parsed = readinessSchema.safeParse(await res.json());
      if (parsed.success) {
        return { state: parsed.data.data.status, checks: parsed.data.data.checks };
      }
    } catch {
      // try again
    }
  }
  return { state: 'unreachable' };
}
