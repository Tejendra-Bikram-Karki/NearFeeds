import { SESSION_COOKIE } from '@nearfeeds/constants';
import { cookies } from 'next/headers';
import { apiBase } from './seo';

type Fetch = typeof fetch;
const baseFetch: Fetch =
  (globalThis.fetch as Fetch & { _nextOriginalFetch?: Fetch })._nextOriginalFetch ??
  globalThis.fetch;

/**
 * Whether the visitor has a session cookie at all. Cheap, but the cookie may
 * have expired or been revoked, so use `hasLiveSession` before redirecting
 * anyone away from a sign-in page.
 */
export async function hasSessionCookie(): Promise<boolean> {
  return (await cookies()).has(SESSION_COOKIE);
}

/**
 * Asks the API whether the session cookie still belongs to a signed-in,
 * fully verified member. Never throws: if the API is down it answers false,
 * so the visitor sees the login form instead of a redirect loop.
 */
export async function hasLiveSession(): Promise<boolean> {
  const jar = await cookies();
  const session = jar.get(SESSION_COOKIE);
  if (!session) return false;
  try {
    const res = await baseFetch(`${apiBase()}/me`, {
      headers: { cookie: `${SESSION_COOKIE}=${session.value}`, accept: 'application/json' },
      cache: 'no-store',
      signal: AbortSignal.timeout(3000),
    });
    return res.ok;
  } catch {
    return false;
  }
}
