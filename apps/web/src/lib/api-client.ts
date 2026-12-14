import { CSRF_COOKIE, CSRF_HEADER, type ErrorCode } from '@nearfeeds/constants';
import { type FieldError, problemDetailsSchema } from '@nearfeeds/validation';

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
  const headers: Record<string, string> = { accept: 'application/json' };
  if (init.body !== undefined) headers['content-type'] = 'application/json';
  if (method !== 'GET') {
    // The API sets the CSRF cookie on first contact; fetch it if missing.
    if (!readCookie(CSRF_COOKIE))
      await fetch('/api/v1/health/live', { credentials: 'same-origin' });
    const token = readCookie(CSRF_COOKIE);
    if (token) headers[CSRF_HEADER] = token;
  }

  let res: Response;
  try {
    res = await fetch(`/api/v1${path}`, {
      method,
      headers,
      credentials: 'same-origin',
      ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    });
  } catch {
    throw new ApiError(0, 'NETWORK_ERROR', 'Could not reach NearFeeds. Check your connection.');
  }

  if (res.status === 204 || res.status === 202) {
    const text = await res.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }
  const body: unknown = await res.json().catch(() => undefined);
  if (res.ok) return body as T;

  const problem = problemDetailsSchema.safeParse(body);
  if (problem.success) {
    throw new ApiError(
      res.status,
      problem.data.code,
      problem.data.detail ?? problem.data.title,
      problem.data.errors ?? [],
    );
  }
  throw new ApiError(res.status, 'INTERNAL_ERROR', 'Something went wrong. Please try again.');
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
}
