import { SESSION_COOKIE } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { openSectors } from '../lib/sectors';
import { Logo } from './logo';
import { type Space, SpaceSwitcher, openSpaces } from './space-switcher';

/**
 * Header for public pages: the spaces (jobs, nearby places, Walk Together)
 * that are open, and log in or go to the dashboard.
 */
export async function SiteHeader({
  space = null,
  blend = false,
}: {
  space?: Space | null;
  /** No border or shadow, so the page's top colour flows into the header (the landing page). */
  blend?: boolean;
}) {
  const signedIn = (await cookies()).has(SESSION_COOKIE);
  const spaces = openSpaces((await openSectors()) ?? []);
  return (
    <header
      className={cn(
        'sticky top-0 z-40 border-b backdrop-blur-xl transition-colors',
        blend
          ? 'border-transparent bg-surface/70'
          : 'border-border/70 bg-surface/80 shadow-[0_1px_12px_-6px_rgb(102_41_250/0.15)]',
      )}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-3 px-4 sm:px-6">
        <Logo />
        <SpaceSwitcher active={space} open={spaces} className="hidden md:flex" />
        <nav aria-label="Main" className="flex items-center gap-2">
          {spaces.length > 1 ? null : (
            <Link href="/jobs" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
              Find jobs
            </Link>
          )}
          <Link
            // Visitors see plans and how hiring works; members go straight to their organizations.
            href={signedIn ? '/employer' : '/pricing'}
            className={cn(
              buttonVariants({ variant: 'ghost', size: 'sm' }),
              'hidden sm:inline-flex',
            )}
          >
            For organizations
          </Link>
          {signedIn ? (
            <Link
              href="/dashboard"
              className={cn(
                buttonVariants({ size: 'sm' }),
                'border-0 bg-gradient-to-r from-primary to-[#9b6bff] shadow-md shadow-primary/30',
              )}
            >
              Go to dashboard
            </Link>
          ) : (
            <>
              <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
                Log in
              </Link>
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ size: 'sm' }),
                  'border-0 bg-gradient-to-r from-primary to-[#9b6bff] shadow-md shadow-primary/30',
                )}
              >
                Sign up
              </Link>
            </>
          )}
        </nav>
      </div>
      {spaces.length > 1 ? (
        <div className="border-t border-border px-4 py-2 md:hidden">
          <SpaceSwitcher
            active={space}
            open={spaces}
            className="w-full [&>a]:flex-1 [&>a]:justify-center"
          />
        </div>
      ) : null}
    </header>
  );
}
