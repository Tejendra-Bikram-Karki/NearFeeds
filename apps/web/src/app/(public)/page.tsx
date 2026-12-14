import { APP_NAME, APP_TAGLINE, RADIUS_STOPS_KM, SESSION_COOKIE } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import { cookies } from 'next/headers';
import Link from 'next/link';
import { Suspense } from 'react';
import { PlatformStatus } from './platform-status';

// The footer shows live API status, so this page renders per request.
export const dynamic = 'force-dynamic';

const AUDIENCES = [
  {
    title: 'For job seekers',
    body: 'Pick a place and a radius, and see vacancies around you ranked by how well they fit your skills, experience and expectations.',
  },
  {
    title: 'For employers',
    body: 'Publish jobs for each branch and discover suitable candidates nearby who have chosen to be discoverable.',
  },
  {
    title: 'Privacy first',
    body: 'No background tracking. You choose your discovery location, and employers only ever see an approximate distance.',
  },
] as const;

export default async function HomePage() {
  const signedIn = (await cookies()).has(SESSION_COOKIE);
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-4 sm:px-6">
          <span className="text-lg font-semibold tracking-tight">
            Near<span className="text-primary">Feeds</span>
          </span>
          <nav aria-label="Account" className="flex items-center gap-2">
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

      <main className="flex-1">
        <section className="mx-auto max-w-6xl px-4 pt-16 pb-12 sm:px-6 sm:pt-24">
          <p className="text-sm font-medium text-accent-hover">Launching in Nepal</p>
          <h1 className="mt-3 max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl">
            {APP_TAGLINE}
          </h1>
          <p className="mt-5 max-w-2xl text-lg text-muted-foreground">
            {APP_NAME} connects people looking for work with businesses hiring nearby. Search from 1
            km to {RADIUS_STOPS_KM.at(-1)} km around any place you choose, in a map or a list.
          </p>
          <p className="mt-8 inline-flex rounded-lg bg-primary-soft px-4 py-2 text-sm text-primary">
            We are building the platform now. Create your account today; jobs open with the first
            release.
          </p>
        </section>

        <section aria-labelledby="how-it-works" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <h2 id="how-it-works" className="text-xl font-semibold">
            How {APP_NAME} works
          </h2>
          <ul className="mt-6 grid gap-4 sm:grid-cols-3">
            {AUDIENCES.map((item) => (
              <li key={item.title} className="rounded-lg border border-border bg-surface p-6">
                <h3 className="font-semibold">{item.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{item.body}</p>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <span>
            © {new Date().getFullYear()} {APP_NAME}
          </span>
          <Suspense fallback={<span className="text-xs">Checking status...</span>}>
            <PlatformStatus />
          </Suspense>
        </div>
      </footer>
    </div>
  );
}
