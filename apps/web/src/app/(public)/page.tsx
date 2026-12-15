import { APP_NAME, APP_TAGLINE, SECTOR_EMOJI } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { JobCardView } from '../../components/job-card';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { placeSlug } from '../../lib/browse';
import { PLANNED_SECTORS, openSectors } from '../../lib/sectors';
import type { JobCard } from '../../lib/types';
import { apiBase, jsonLdString, siteUrl } from '@/lib/seo';
import { AudienceTabs } from './home/audience-tabs';
import { CountUp } from './home/count-up';
import { HeroSearch } from './home/hero-search';
import { Radar } from './home/radar';
import { PlatformStatus } from './platform-status';

// The footer shows live API status, so this page renders per request.
export const dynamic = 'force-dynamic';

interface HomeStats {
  liveJobs: number;
  companies: number;
  categories: { id: string; slug: string; name: string; jobs: number }[];
  latest: JobCard[];
  areas: { district: string; jobs: number }[];
}

async function homeStats(): Promise<HomeStats | null> {
  const res = await fetch(`${apiBase()}/stats/home`, {
    headers: { accept: 'application/json' },
    next: { revalidate: 60 },
    signal: AbortSignal.timeout(3000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: HomeStats }).data;
}

const CATEGORY_ICONS: Record<string, string> = {
  'accounting-finance': '📊',
  administration: '🗂️',
  agriculture: '🌾',
  'banking-insurance': '🏦',
  'beauty-wellness': '💇',
  'cleaning-housekeeping': '🧹',
  'construction-engineering': '🏗️',
  'customer-service': '🎧',
  'delivery-driving': '🛵',
  'design-media': '🎨',
  'education-teaching': '📚',
  healthcare: '🩺',
  'hospitality-tourism': '🏨',
  'human-resources': '🤝',
  'it-software': '💻',
  legal: '⚖️',
  manufacturing: '🏭',
  'ngo-development': '🌱',
  'retail-shop': '🛍️',
  'sales-marketing': '📣',
  security: '🛡️',
};

const FEATURES = [
  {
    icon: '🧭',
    title: 'Distance-first ranking',
    body: 'Every job shows how far it is. Widen from 1 km to the whole district in one tap.',
    wide: true,
  },
  {
    icon: '✅',
    title: 'Screening questions',
    body: 'Employers ask must-haves up front, so the right people rise to the top.',
  },
  {
    icon: '✨',
    title: 'Optional AI second opinion',
    body: 'Free Gemini AI scores fit from anonymised facts, only if the employer turns it on.',
  },
  {
    icon: '🪪',
    title: 'A profile that works for you',
    body: 'Photo, cover, experience and skills, with control over who sees what.',
    wide: true,
  },
  {
    icon: '💬',
    title: 'Feed and messages',
    body: 'Post, react, mention people and chat with employers and neighbours.',
  },
  {
    icon: '🔖',
    title: 'Save for later',
    body: 'Keep jobs you like in one list and apply when you are ready.',
  },
  {
    icon: '🔒',
    title: 'Privacy first',
    body: 'No background tracking. Contact details are shared only when you apply.',
  },
] as const;

const FAQ = [
  [
    'Is NearFeeds free for job seekers?',
    'Yes. Creating a profile, searching, saving and applying to jobs are free.',
  ],
  [
    'How does NearFeeds know what is near me?',
    'You choose a town, a point on the map, or share your location for one search. We never track you in the background, and employers only see an approximate distance.',
  ],
  [
    'Can employers see my phone number?',
    'Only when you apply to their job or accept their invitation. You can hide your contact details on your profile at any time.',
  ],
  [
    'How do employers post a job?',
    'Create an organization, add your branches and post a job for each one. Verified businesses publish instantly; others are checked by our team first.',
  ],
  [
    'Does NearFeeds use AI to judge applicants?',
    'Only if an employer turns it on. It then gives a second opinion from anonymised facts, never names, contact details or photos, and people always make the decision.',
  ],
] as const;

export default async function HomePage() {
  const base = siteUrl();
  const [stats, sectors] = await Promise.all([homeStats(), openSectors()]);
  const openMore = (sectors ?? []).filter((x) => x.slug !== 'jobs');
  const openSlugs = new Set(openMore.map((x) => x.slug));
  const soon = PLANNED_SECTORS.filter((x) => !openSlugs.has(x.slug));
  const categories = (stats?.categories ?? [])
    .slice()
    .sort((a, b) => b.jobs - a.jobs)
    .slice(0, 8);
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
      slogan: APP_TAGLINE,
    },
    {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: FAQ.map(([q, a]) => ({
        '@type': 'Question',
        name: q,
        acceptedAnswer: { '@type': 'Answer', text: a },
      })),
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
        {/* Hero */}
        <section className="relative overflow-hidden border-b border-border bg-surface">
          <div
            aria-hidden
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_1px_1px,var(--color-border)_1px,transparent_0)] [background-size:24px_24px] [mask-image:linear-gradient(to_bottom,black,transparent)]"
          />
          <div
            aria-hidden
            className="pointer-events-none absolute -top-40 -right-32 size-[36rem] rounded-full bg-primary/10 blur-3xl"
          />
          <div className="relative mx-auto grid max-w-6xl gap-10 px-4 pt-14 pb-16 sm:px-6 sm:pt-20 lg:grid-cols-[1.25fr_1fr] lg:items-center">
            <div className="animate-nf-fade-up">
              <p className="inline-flex items-center gap-2 rounded-full border border-border bg-background px-3 py-1 text-sm font-medium">
                <span className="relative flex size-2">
                  <span className="animate-nf-ping absolute inline-flex size-full rounded-full bg-success" />
                  <span className="relative inline-flex size-2 rounded-full bg-success" />
                </span>
                {stats ? (
                  <span>
                    <CountUp value={stats.liveJobs} /> jobs live near you
                  </span>
                ) : (
                  'Now live in Nepal'
                )}
              </p>
              <h1 className="mt-5 text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
                Find work <span className="text-primary">near you.</span>
                <br />
                Hire people <span className="text-accent-hover">around you.</span>
              </h1>
              <p className="mt-4 max-w-xl text-lg text-muted-foreground">
                {APP_NAME} is the location-first job platform: every opening ranked by how well it
                fits and how far it is, with a hiring pipeline employers actually enjoy.
              </p>
              <HeroSearch />
            </div>
            <Radar pins={(stats?.latest ?? []).map((j) => ({ title: j.title, area: j.area }))} />
          </div>
        </section>

        {/* Live numbers */}
        {stats ? (
          <section
            aria-label="NearFeeds in numbers"
            className="border-b border-border bg-background"
          >
            <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-6 px-4 py-8 sm:px-6 md:grid-cols-4">
              {[
                ['Live jobs', stats.liveJobs],
                ['Hiring companies', stats.companies],
                ['Districts hiring', stats.areas.length],
                ['Job categories', stats.categories.length],
              ].map(([label, value]) => (
                <div key={label as string}>
                  <dt className="text-sm text-muted-foreground">{label}</dt>
                  <dd className="mt-1 text-3xl font-bold tracking-tight">
                    <CountUp value={value as number} />
                  </dd>
                </div>
              ))}
            </dl>
          </section>
        ) : null}

        {/* Categories */}
        {categories.length ? (
          <section aria-labelledby="categories" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <div>
                <p className="text-sm font-semibold tracking-wide text-primary uppercase">
                  Explore
                </p>
                <h2 id="categories" className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
                  Jobs by category
                </h2>
              </div>
              <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
                See all jobs →
              </Link>
            </div>
            <ul className="mt-6 grid grid-cols-2 gap-3 md:grid-cols-4">
              {categories.map((c) => (
                <li key={c.id}>
                  <Link
                    href={`/jobs/category/${c.slug}` as Route}
                    className="group flex h-full items-center gap-3 rounded-2xl border border-border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5"
                  >
                    <span
                      aria-hidden
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-xl transition group-hover:scale-110"
                    >
                      {CATEGORY_ICONS[c.slug] ?? '💼'}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-semibold">{c.name}</span>
                      <span className="block text-xs text-muted-foreground">
                        {c.jobs} {c.jobs === 1 ? 'job' : 'jobs'}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* Latest jobs */}
        {stats?.latest.length ? (
          <section aria-labelledby="latest" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
            <h2 id="latest" className="text-2xl font-bold tracking-tight sm:text-3xl">
              Just posted
            </h2>
            <div className="mt-6 grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {stats.latest.map((j) => (
                <JobCardView key={j.id} job={j} />
              ))}
            </div>
          </section>
        ) : null}

        {/* How it works */}
        <section
          id="how"
          aria-labelledby="how-title"
          className="mx-auto max-w-6xl px-4 pt-20 sm:px-6"
        >
          <p className="text-sm font-semibold tracking-wide text-primary uppercase">How it works</p>
          <h2 id="how-title" className="mt-1 mb-6 text-2xl font-bold tracking-tight sm:text-3xl">
            Built for both sides of the counter
          </h2>
          <AudienceTabs />
        </section>

        {/* Features */}
        <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <h2 id="features" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Everything in one place
          </h2>
          <ul className="mt-6 grid gap-3 md:grid-cols-3">
            {FEATURES.map((f) => (
              <li
                key={f.title}
                className={cn(
                  'rounded-2xl border border-border bg-surface p-6 transition hover:border-primary/40',
                  'wide' in f && f.wide && 'md:col-span-2',
                )}
              >
                <span aria-hidden className="text-2xl">
                  {f.icon}
                </span>
                <h3 className="mt-3 font-semibold">{f.title}</h3>
                <p className="mt-1 text-sm leading-6 text-muted-foreground">{f.body}</p>
              </li>
            ))}
          </ul>
        </section>

        {/* Areas */}
        {stats?.areas.length ? (
          <section aria-labelledby="areas" className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
            <h2 id="areas" className="text-2xl font-bold tracking-tight sm:text-3xl">
              Hiring now in
            </h2>
            <ul className="mt-6 flex flex-wrap gap-2">
              {stats.areas.map((a) => (
                <li key={a.district}>
                  <Link
                    href={`/jobs/in/${placeSlug(a.district)}` as Route}
                    className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-4 py-2 text-sm transition hover:border-primary/40 hover:text-primary"
                  >
                    <span aria-hidden>📍</span>
                    Jobs in {a.district}
                    <span className="rounded-full bg-muted px-2 text-xs text-muted-foreground">
                      {a.jobs}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        {/* More than jobs */}
        <section aria-labelledby="more" className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <div className="overflow-hidden rounded-3xl bg-foreground p-8 text-background sm:p-12">
            <p className="text-sm font-semibold tracking-wide text-accent uppercase">
              {openMore.length ? 'Now open' : 'Coming soon'}
            </p>
            <h2 id="more" className="mt-2 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl">
              Everything near you, not just jobs
            </h2>
            <p className="mt-3 max-w-2xl text-sm leading-6 opacity-80">
              The same nearby search for local shops, restaurants, places to stay, offers and trips,
              so one app shows what is around you.
            </p>
            <ul className="mt-6 flex flex-wrap gap-2">
              {openMore.map((x) => (
                <li key={x.slug}>
                  <Link
                    href={`/explore/${x.slug}` as Route}
                    className="inline-flex items-center gap-2 rounded-full bg-accent px-4 py-2 text-sm font-medium text-accent-foreground hover:bg-accent-hover"
                  >
                    <span aria-hidden>{SECTOR_EMOJI[x.icon ?? ''] ?? '📍'}</span>
                    {x.name}
                  </Link>
                </li>
              ))}
              {soon.map((x) => (
                <li
                  key={x.slug}
                  className="inline-flex items-center gap-2 rounded-full bg-background/10 px-4 py-2 text-sm"
                >
                  <span aria-hidden>{SECTOR_EMOJI[x.icon]}</span>
                  {x.name}
                  <span className="text-xs opacity-60">soon</span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq" className="mx-auto max-w-3xl px-4 pt-20 sm:px-6">
          <h2 id="faq" className="text-center text-2xl font-bold tracking-tight sm:text-3xl">
            Questions, answered
          </h2>
          <div className="mt-6 divide-y divide-border rounded-2xl border border-border bg-surface">
            {FAQ.map(([q, a]) => (
              <details key={q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium">
                  {q}
                  <span
                    aria-hidden
                    className="text-xl text-muted-foreground transition group-open:rotate-45"
                  >
                    +
                  </span>
                </summary>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">{a}</p>
              </details>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="mx-auto max-w-6xl px-4 py-20 sm:px-6">
          <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-primary to-primary-hover px-6 py-12 text-center text-primary-foreground sm:px-12">
            <div
              aria-hidden
              className="pointer-events-none absolute -top-20 -right-20 size-72 rounded-full bg-accent/30 blur-3xl"
            />
            <h2 className="relative text-2xl font-bold tracking-tight sm:text-4xl">
              Your next opportunity is around the corner
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl opacity-90">
              Join free in a minute. Find work nearby, or post your first job today.
            </p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href="/register"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'bg-surface text-primary hover:bg-primary-soft',
                )}
              >
                Get started free
              </Link>
              <Link
                href="/employer"
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'bg-accent text-accent-foreground hover:bg-accent-hover',
                )}
              >
                Post a job
              </Link>
            </div>
          </div>
        </section>
      </main>

      <SiteFooter
        status={
          <Suspense fallback={<span>Checking status...</span>}>
            <PlatformStatus />
          </Suspense>
        }
      />
    </div>
  );
}
