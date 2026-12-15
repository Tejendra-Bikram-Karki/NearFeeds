import { SESSION_COOKIE } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import { cookies } from 'next/headers';
import Link from 'next/link';

/** Header for public pages: find jobs, and log in or go to the dashboard. */
export async function SiteHeader() {
  const signedIn = (await cookies()).has(SESSION_COOKIE);
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Link href="/" className="text-lg font-semibold tracking-tight">
          Near<span className="text-primary">Feeds</span>
        </Link>
        <nav aria-label="Main" className="flex items-center gap-2">
          <Link href="/jobs" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Find jobs
          </Link>
          <Link
            href="/employer"
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'hidden sm:inline-flex',
            )}
          >
            For employers
          </Link>
          {signedIn ? (
            <Link href="/dashboard" className={buttonVariants({ size: 'sm' })}>
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                Log in
              </Link>
              <Link href="/register" className={buttonVariants({ size: 'sm' })}>
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
