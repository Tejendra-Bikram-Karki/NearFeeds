import { SESSION_COOKIE } from '@nearfeeds/constants';
import { type NextRequest, NextResponse } from 'next/server';

/**
 * Sends visitors without a session cookie to the login page before any
 * signed-in page renders. The API still checks every request; this only
 * saves a round trip and a flash of empty content.
 */
export function proxy(request: NextRequest) {
  if (request.cookies.has(SESSION_COOKIE)) return NextResponse.next();
  const login = new URL('/login', request.url);
  login.searchParams.set('next', `${request.nextUrl.pathname}${request.nextUrl.search}`);
  return NextResponse.redirect(login);
}

export const config = {
  matcher: [
    '/dashboard/:path*',
    '/feed/:path*',
    '/messages/:path*',
    '/people/:path*',
    '/profile/:path*',
    '/applications/:path*',
    '/notifications/:path*',
    '/employer/:path*',
    '/account/:path*',
    '/admin/:path*',
    '/walk/:path*',
    '/earn/:path*',
    '/my-events/:path*',
  ],
};
