import { notFound } from 'next/navigation';
import { apiUnreachable } from '../lib/server-api';
import { ErrorState } from './error-state';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/**
 * For a page whose data did not load: a "temporarily unavailable" page when
 * the API could not be reached, otherwise the normal 404.
 */
export function missingOrOffline() {
  if (!apiUnreachable()) notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="flex-1">
        <ErrorState />
      </main>
      <SiteFooter />
    </div>
  );
}
