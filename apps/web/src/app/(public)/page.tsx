import { APP_NAME, APP_TAGLINE, RADIUS_STOPS_KM } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import Link from 'next/link';
import { Suspense } from 'react';
import { SiteHeader } from '../../components/site-header';
import { jsonLdString, siteUrl } from '@/lib/seo';
import { PlatformStatus } from './platform-status';

// The footer shows live API status, so this page renders per request.
export const dynamic = 'force-dynamic';

const SEEKER_STEPS = [
  {
    icon: '📍',
    title: 'Pick your place',
    body: `Choose a town or tap the map, then how far you can travel: 1 km to ${RADIUS_STOPS_KM.at(-1)} km.`,
  },
  {
    icon: '🎯',
    title: 'See your best matches',
    body: 'Jobs are ranked by how well they fit your skills, experience, pay and distance.',
  },
  {
    icon: '📈',
    title: 'Track every step',
    body: 'Apply in one tap and follow your application from screening to interview to offer.',
  },
] as const;

const EMPLOYER_POINTS = [
  'Post jobs for each branch and reach people who live nearby',
  'Screen, shortlist and schedule interviews on one board',
  'Hand applicants between HR and interviewers with notes',
  'Verified business badge so candidates trust your listings',
] as const;

export default function HomePage() {
  const base = siteUrl();
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'WebSite',
      name: APP_NAME,
      url: `${base}/`,
      potentialAction: {
        '@type': 'SearchAction',
        target: { '@type': 'EntryPoint', urlTemplate: `${base}/jobs?q={search_term_string}` },
        'query-input': 'required name=search_term_string',
      },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'Organization',
      name: APP_NAME,
      url: `${base}/`,
      logo: `${base}/icon.svg`,
      areaServed: { '@type': 'Country', name: 'Nepal' },
    },
  ];
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />

      <main className="flex-1">
        <section className="relative overflow-hidden border-b border-border bg-surface">
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 -right-32 size-[36rem] rounded-full bg-primary/10 blur-3xl"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -bottom-48 -left-24 size-[28rem] rounded-full bg-accent/10 blur-3xl"
          />
          <div className="relative mx-auto max-w-6xl px-4 pt-16 pb-16 sm:px-6 sm:pt-24 sm:pb-24">
            <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-sm font-medium">
              <span className="size-2 rounded-full bg-success" aria-hidden />
              Now live in Nepal
            </p>
            <h1 className="mt-5 max-w-3xl text-4xl font-bold tracking-tight sm:text-6xl">
              {APP_TAGLINE}
            </h1>
            <p className="mt-4 text-xl font-semibold sm:text-2xl">
              Find work <span className="text-primary">near you.</span> Hire people{' '}
              <span className="text-accent-hover">around you.</span>
            </p>
            <p className="mt-3 max-w-2xl text-lg text-muted-foreground">
              {APP_NAME} matches job seekers with businesses hiring nearby, ranked by fit and
              distance, with every application tracked from screening to hire.
            </p>

            <form
              action="/jobs"
              role="search"
              className="mt-8 flex max-w-2xl flex-col gap-2 rounded-2xl border border-border bg-surface p-2 shadow-lg shadow-primary/5 sm:flex-row"
            >
              <label htmlFor="home-q" className="sr-only">
                Job title or keyword
              </label>
              <input
                id="home-q"
                name="q"
                maxLength={100}
                placeholder="Job title or keyword, for example cashier"
                className="h-12 flex-1 rounded-xl bg-transparent px-4 text-base outline-none placeholder:text-muted-foreground focus-visible:bg-muted"
              />
              <button
                type="submit"
                className={`${buttonVariants({ size: 'lg' })} h-12 rounded-xl px-6`}
              >
                Search jobs nearby
              </button>
            </form>
            <p className="mt-3 text-sm text-muted-foreground">
              Popular:{' '}
              {['Cashier', 'Accountant', 'Driver', 'Sales', 'Teacher'].map((t, i) => (
                <span key={t}>
                  {i ? ', ' : ''}
                  <Link href={`/jobs?q=${t.toLowerCase()}`} className="hover:text-primary">
                    {t}
                  </Link>
                </span>
              ))}
            </p>
          </div>
        </section>

        <section aria-labelledby="seekers" className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">
            For job seekers
          </p>
          <h2 id="seekers" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
            Three steps to your next job
          </h2>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {SEEKER_STEPS.map((s, i) => (
              <li
                key={s.title}
                className="group rounded-2xl border border-border bg-surface p-6 transition hover:-translate-y-0.5 hover:shadow-lg hover:shadow-primary/5"
              >
                <div className="flex items-center justify-between">
                  <span
                    aria-hidden
                    className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-xl"
                  >
                    {s.icon}
                  </span>
                  <span className="text-sm font-semibold text-muted-foreground">0{i + 1}</span>
                </div>
                <h3 className="mt-4 font-semibold">{s.title}</h3>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{s.body}</p>
              </li>
            ))}
          </ol>
          <div className="mt-8 flex flex-wrap gap-3">
            <Link href="/register" className={buttonVariants({ size: 'lg' })}>
              Create your free profile
            </Link>
            <Link href="/jobs" className={buttonVariants({ variant: 'outline', size: 'lg' })}>
              Browse the map
            </Link>
          </div>
        </section>

        <section aria-labelledby="employers" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
          <div className="grid overflow-hidden rounded-3xl bg-foreground text-background md:grid-cols-2">
            <div className="p-8 sm:p-12">
              <p className="text-sm font-semibold tracking-wide text-accent uppercase">
                For employers
              </p>
              <h2 id="employers" className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
                A hiring pipeline your whole team can run
              </h2>
              <ul className="mt-6 space-y-3">
                {EMPLOYER_POINTS.map((p) => (
                  <li key={p} className="flex gap-3 text-sm leading-6 opacity-90">
                    <span
                      aria-hidden
                      className="mt-1 flex size-4 shrink-0 items-center justify-center rounded-full bg-accent text-[0.6rem] font-bold text-accent-foreground"
                    >
                      ✓
                    </span>
                    {p}
                  </li>
                ))}
              </ul>
              <Link
                href="/employer"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'mt-8 bg-accent text-accent-foreground hover:bg-accent-hover',
                )}
              >
                Start hiring
              </Link>
            </div>
            <div
              aria-hidden
              className="relative hidden items-center justify-center bg-gradient-to-br from-primary to-primary-hover p-10 md:flex"
            >
              <div className="w-full max-w-xs space-y-3">
                {[
                  ['Anjali S.', 'Interview set', 'bg-primary-soft text-primary'],
                  ['Bikash T.', 'Shortlisted', 'bg-primary-soft text-primary'],
                  ['Pooja K.', 'Hired', 'bg-success-soft text-success'],
                ].map(([n, st, tone]) => (
                  <div
                    key={n}
                    className="flex items-center gap-3 rounded-xl bg-surface p-3 text-foreground shadow-lg"
                  >
                    <span className="flex size-9 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary">
                      {n!.slice(0, 1)}
                      {n!.split(' ')[1]?.slice(0, 1)}
                    </span>
                    <span className="flex-1 text-sm font-medium">{n}</span>
                    <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${tone}`}>
                      {st}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        <section aria-labelledby="privacy" className="mx-auto max-w-6xl px-4 pb-20 sm:px-6">
          <div className="flex flex-col items-start gap-4 rounded-2xl border border-border bg-surface p-6 sm:flex-row sm:items-center sm:p-8">
            <span
              aria-hidden
              className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-success-soft text-2xl"
            >
              🔒
            </span>
            <div>
              <h2 id="privacy" className="font-semibold">
                Privacy first
              </h2>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">
                No background tracking. You choose your search location, employers only ever see an
                approximate distance, and your contact details are shared only when you apply.
              </p>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-border bg-surface">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-6 text-sm text-muted-foreground sm:px-6">
          <span>
            © {new Date().getFullYear()} {APP_NAME} · Opportunities around you
          </span>
          <nav aria-label="Footer" className="flex gap-4">
            <Link href="/jobs" className="hover:text-foreground">
              Find jobs
            </Link>
            <Link href="/employer" className="hover:text-foreground">
              For employers
            </Link>
          </nav>
          <Suspense fallback={<span className="text-xs">Checking status...</span>}>
            <PlatformStatus />
          </Suspense>
        </div>
      </footer>
    </div>
  );
}
