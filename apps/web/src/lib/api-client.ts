import { CSRF_COOKIE, CSRF_HEADER, ERROR_CODES, type ErrorCode } from '@nearfeeds/constants';
import type { FieldError, ProblemDetails } from '@nearfeeds/validation';

/** An API error in the shape of its RFC 9457 problem details. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: ErrorCode | 'NETWORK_ERROR',
    message: string,
    readonly fieldErrors: FieldError[] = [],
  ) {
    super(message);
  }
}

const KNOWN_CODES = new Set<unknown>(Object.values(ERROR_CODES));

/**
 * The API's problem details, or null when something else answered. Checked by
 * hand because every page loads this file, and Zod would add 34 KB to each.
 */
function asProblem(body: unknown): ProblemDetails | null {
  if (!body || typeof body !== 'object') return null;
  const p = body as Partial<Record<keyof ProblemDetails, unknown>>;
  const ok =
    typeof p.title === 'string' &&
    typeof p.status === 'number' &&
    KNOWN_CODES.has(p.code) &&
    (p.detail === undefined || typeof p.detail === 'string') &&
    (p.errors === undefined || Array.isArray(p.errors));
  return ok ? (body as ProblemDetails) : null;
}

function readCookie(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.split('; ').find((c) => c.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : undefined;
}

/**
 * Calls the API through the same-origin /api/v1 rewrite. Sends the CSRF
 * token on writes, returns the parsed body, and throws ApiError otherwise.
 */
export async function api<T = unknown>(
  path: string,
  init: { method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE'; body?: unknown } = {},
): Promise<T> {
  const method = init.method ?? (init.body === undefined ? 'GET' : 'POST');
  if (method !== 'GET' && !readCookie(CSRF_COOKIE)) {
    // The API sets the CSRF cookie on first contact; fetch it if missing.
    await fetch('/api/v1/health/live', { credentials: 'same-origin' }).catch(() => undefined);
  }

  let res = await send(path, method, init.body);
  // On a first visit, parallel requests can each set a fresh CSRF cookie, so the token
  // read before sending may already be replaced. Retry once with the current cookie.
  if (res.status === 403 && method !== 'GET') {
    const problem = asProblem(
      await res
        .clone()
        .json()
        .catch(() => null),
    );
    if (problem?.code === ERROR_CODES.CSRF_FAILED) {
      res = await send(path, method, init.body);
    }
  }

  if (res.status === 204 || res.status === 202) {
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (res.ok) return body as T;

  const problem = asProblem(body);
  if (problem) {
    if (problem.code === ERROR_CODES.UNAUTHENTICATED) reportSessionEnded();
    throw new ApiError(
      res.status,
      problem.code,
      problem.detail ?? problem.title,
      problem.errors ?? [],
    );
  }
  if (res.status >= 500) {
    // No problem details means the API itself did not answer (the dev proxy or a
    // gateway did), so the service is down rather than the request being wrong.
    reportUnreachable();
    throw new ApiError(res.status, 'NETWORK_ERROR', UNAVAILABLE_MESSAGE);
  }
  throw new ApiError(res.status, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
}

/** Fired on window whenever the API cannot be reached; the connection banner listens. */
export const API_UNREACHABLE_EVENT = 'nearfeeds:api-unreachable';
export const UNAVAILABLE_MESSAGE =
  'NearFeeds is temporarily unavailable. Please try again in a moment.';

export const OFFLINE_MESSAGE =
  'No internet connection. Check your Wi-Fi or mobile data and try again.';

/** Whether the browser says it has no network at all. */
export function isOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false;
}

/** What to tell people when a request could not be sent: offline, or NearFeeds unreachable. */
export function networkMessage(): string {
  return isOffline() ? OFFLINE_MESSAGE : 'Could not reach NearFeeds. Check your connection.';
}

/**
 * A message that is safe to show people for any error. Browser network errors
 * ("Failed to fetch", "NetworkError…", "Load failed") become plain words.
 */
export function friendlyError(e: unknown, fallback = 'Something went wrong. Please try again.') {
  if (e instanceof ApiError) return e.message;
  if (isOffline()) return OFFLINE_MESSAGE;
  if (e instanceof Error && /^(failed to fetch|load failed|networkerror)/i.test(e.message)) {
    return 'Could not reach NearFeeds. Check your connection.';
  }
  return e instanceof Error && e.message ? e.message : fallback;
}

/** Fired on window when the API says the session is gone; signed-in pages send people to log in. */
export const SESSION_ENDED_EVENT = 'nearfeeds:session-ended';

function reportSessionEnded(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(SESSION_ENDED_EVENT));
}

function reportUnreachable(): void {
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(API_UNREACHABLE_EVENT));
}

export interface CurrentUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  status: string;
  mfa: { enabled: boolean; recoveryCodesLeft: number };
  platformRoles: string[];
  platformPermissions: string[];
  employerMode: boolean;
  organizationCount: number;
  /** Show the Organization area (employer mode on, or already in a team). */
  isEmployer: boolean;
  avatarId: string | null;
}

async function send(path: string, method: string, body: unknown): Promise<Response> {
  const headers: Record<string, string> = { accept: 'application/json' };
  if (body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') {
    const token = readCookie(CSRF_COOKIE);
    if (token) headers[CSRF_HEADER] = token;
  }
  const request = () =>
    fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
    });
  // Reads are retried through a brief blip (the API restarting after a deploy, a
  // phone switching networks) so people don't see an error for a hiccup.
  // Writes are sent once: repeating them could post or pay twice.
  const delays = method === 'GET' ? GET_RETRY_DELAYS_MS : [];
  for (let attempt = 0; ; attempt += 1) {
    try {
      const res = await request();
      if (!isGatewayError(res) || attempt >= delays.length) return res;
    } catch {
      if (attempt >= delays.length || isOffline()) {
        reportUnreachable();
        throw new ApiError(0, 'NETWORK_ERROR', networkMessage());
      }
    }
    await new Promise((resolve) => setTimeout(resolve, delays[attempt]));
  }
}

const GET_RETRY_DELAYS_MS = [400, 1200, 2500];

/** A 502/503/504 from the proxy in front of the API, not an answer from the API itself. */
function isGatewayError(res: Response): boolean {
  return (
    (res.status === 502 || res.status === 503 || res.status === 504) &&
    !(res.headers.get('content-type') ?? '').includes('problem+json')
  );
}
