import { apiBase } from './seo';

/**
 * Reads from the NearFeeds API on the server, for server components and
 * route handlers.
 *
 * It never throws. When the API can't be reached it returns the last good
 * copy (if there is one) or null, so pages still render with whatever they
 * have and the visitor sees a friendly empty state rather than an error.
 *
 * It keeps its own short in-memory cache instead of Next's fetch cache: Next
 * re-fetches stale entries in the background and logs every failure with
 * console.error, which shows up as an error overlay in development whenever
 * the API is restarting or down.
 */

type Fetch = typeof fetch;
const baseFetch: Fetch =
  (globalThis.fetch as Fetch & { _nextOriginalFetch?: Fetch })._nextOriginalFetch ??
  globalThis.fetch;

interface Entry {
  at: number;
  body: unknown;
}

const MAX_ENTRIES = 500;
const cache = new Map<string, Entry>();
const inflight = new Map<string, Promise<Answer>>();
/** `undefined` means the API could not be reached; `null` means it answered with an error. */
type Answer = unknown;
/** After a failed connection, skip calls for a moment instead of waiting on each timeout. */
let downUntil = 0;

export interface ServerGetOptions {
  /** Seconds a good answer is reused. 0 always asks the API (a stale copy is still used if it is down). */
  revalidate?: number;
  timeoutMs?: number;
}

/** GET a path under the API base and return the parsed JSON body, or null. */
export async function serverGet<T>(path: string, opts: ServerGetOptions = {}): Promise<T | null> {
  const { revalidate = 60, timeoutMs = 4000 } = opts;
  const url = `${apiBase()}${path}`;
  const now = Date.now();
  const hit = cache.get(url);
  if (hit && revalidate > 0 && now - hit.at < revalidate * 1000) return hit.body as T;
  if (now < downUntil) return (hit?.body as T | undefined) ?? null;

  let pending = inflight.get(url);
  if (!pending) {
    pending = load(url, timeoutMs).finally(() => inflight.delete(url));
    inflight.set(url, pending);
  }
  const body = await pending;
  if (body === undefined) return (hit?.body as T | undefined) ?? null;
  return body as T | null;
}

/** GET a path and return its `data` field, the shape most API answers use. */
export async function serverData<T>(path: string, opts?: ServerGetOptions): Promise<T | null> {
  const body = await serverGet<{ data: T }>(path, opts);
  return body?.data ?? null;
}

async function load(url: string, timeoutMs: number): Promise<Answer> {
  const first = await loadOnce(url, timeoutMs);
  if (first !== undefined) return first;
  // One quick second try: a single refused connection or slow first answer (the
  // API warming up after a restart) should not show visitors an empty page.
  await new Promise((resolve) => setTimeout(resolve, 300));
  const second = await loadOnce(url, timeoutMs);
  if (second === undefined) downUntil = Date.now() + 3000;
  return second;
}

async function loadOnce(url: string, timeoutMs: number): Promise<Answer> {
  try {
    const res = await baseFetch(url, {
      headers: { accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    // A 404 or 400 is a real answer about this resource, not an outage.
    if (!res.ok) {
      cache.delete(url);
      return res.status >= 500 ? undefined : null;
    }
    const body: unknown = await res.json();
    if (cache.size >= MAX_ENTRIES) cache.delete(cache.keys().next().value!);
    cache.set(url, { at: Date.now(), body });
    return body;
  } catch {
    return undefined;
  }
}

/** True for a few seconds after the API could not be reached. */
export function apiUnreachable(): boolean {
  return Date.now() < downUntil;
}
