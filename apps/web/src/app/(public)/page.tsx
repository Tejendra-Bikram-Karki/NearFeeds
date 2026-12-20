import { serverData } from '@/lib/server-api';
import { APP_NAME, APP_TAGLINE, POST_KIND_LABELS, SECTOR_EMOJI } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { Suspense } from 'react';
import { JobCardView } from '../../components/job-card';
import { ListingCardView } from '../../components/listing-card';
import { SectionHead } from '../../components/page-hero';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { placeSlug } from '../../lib/browse';
import { PLANNED_SECTORS, openSectors, sectorListings } from '../../lib/sectors';
import type { JobCard, ListingCard } from '../../lib/types';
import { jsonLdString, siteUrl } from '@/lib/seo';
import { AudienceTabs } from './home/audience-tabs';
import { CountUp } from './home/count-up';
import { LiveBoard, type PulseItem } from './home/live-board';
import { SearchConsole } from './home/search-console';
import { PlatformStatus } from './platform-status';
import { hasSessionCookie } from '../../lib/session';

// The footer shows live API status, so this page renders per request.
export const dynamic = 'force-dynamic';

interface HomeStats {
  liveJobs: number;
  companies: number;
  categories: { id: string; slug: string; name: string; jobs: number }[];
  latest: JobCard[];
  areas: { district: string; jobs: number }[];
  /** Absent on older API responses. */
  community?: { members: number; postsThisWeek: number; recent: PulseItem[] };
}

const POST_ICON: Record<PulseItem['kind'], string> = {
  update: '📣',
  hiring: '💼',
  seeking: '🙋',
  question: '❓',
};

/** The newest places, offers and tours across the open sectors, newest first. */
async function latestPlaces(slugs: string[]): Promise<ListingCard[]> {
  const pages = await Promise.all(slugs.slice(0, 6).map((slug) => sectorListings(slug)));
  return pages
    .flatMap((p) => p?.data.slice(0, 3) ?? [])
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 6);
}

async function homeStats(): Promise<HomeStats | null> {
  return serverData<HomeStats>('/stats/home', { timeoutMs: 3000 });
}

const QUICK_ACTIONS: [string, string, string, string][] = [
  ['/profile', '🧑‍💻', 'Build your profile', 'Get matched to jobs near you'],
  ['/employer', '📣', 'Post a job', 'Reach people who live nearby'],
  ['/employer', '🧑‍💼', 'Find candidates', 'Search job seekers around your branch'],
  ['/employer', '🏪', 'List your business', 'Show up when people search nearby'],
];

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
  const [stats, sectors, signedIn] = await Promise.all([
    homeStats(),
    openSectors(),
    hasSessionCookie(),
  ]);
  const openMore = (sectors ?? []).filter((x) => x.slug !== 'jobs');
  const openSlugs = new Set(openMore.map((x) => x.slug));
  const soon = PLANNED_SECTORS.filter((x) => !openSlugs.has(x.slug));
  const businessSectors = openMore.filter((x) => !['walk', 'earn', 'events'].includes(x.slug));
  const places = await latestPlaces(businessSectors.map((x) => x.slug));
  const pulse = stats?.community?.recent ?? [];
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
      <SiteHeader blend />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />

      <main className="flex-1">
        {/* Hero */}
        <section className="nf-hero-soft relative overflow-hidden">
          <div aria-hidden className="nf-hero-grid-soft pointer-events-none absolute inset-0" />
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pt-14 pb-28 sm:px-6 sm:pt-20 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div className="animate-nf-fade-up">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/20 bg-surface/80 px-3 py-1 text-sm font-medium shadow-sm backdrop-blur">
                <span className="relative flex size-2">
                  <span className="animate-nf-ping absolute inline-flex size-full rounded-full bg-emerald-400" />
                  <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                </span>
                {stats ? (
                  <span>
                    <CountUp value={stats.liveJobs} /> jobs live · {stats.companies} companies
                    hiring
                  </span>
                ) : (
                  'Live worldwide'
                )}
              </p>
              <h1 className="mt-6 text-4xl font-bold tracking-tight text-balance sm:text-5xl lg:text-6xl">
                Find work <span className="nf-brand-text">near you.</span>
                <br />
                Hire people <span className="text-accent">around you.</span>
              </h1>
              <p className="mt-5 max-w-xl text-lg text-muted-foreground">
                {APP_NAME} ranks every opening by how well it fits you and how far it is, and shows
                the people, places and posts around you too.
              </p>
              <SearchConsole
                places={businessSectors.map((x) => ({ slug: x.slug, name: x.name }))}
              />
            </div>
            <LiveBoard jobs={stats?.latest ?? []} places={places} pulse={pulse} />
          </div>
        </section>

        {/* Live numbers */}
        {stats ? (
          <section aria-label="NearFeeds in numbers" className="relative z-10 -mt-16 px-4 sm:px-6">
            <dl className="mx-auto grid max-w-6xl grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
              {(
                [
                  ['Live jobs', stats.liveJobs, '💼', 'from-violet-500 to-primary', '/jobs'],
                  [
                    'Hiring companies',
                    stats.companies,
                    '🏢',
                    'from-sky-500 to-indigo-500',
                    '/jobs',
                  ],
                  [
                    'Members nearby',
                    stats.community?.members ?? 0,
                    '🧑‍🤝‍🧑',
                    'from-emerald-500 to-teal-500',
                    // Members see who is posting nearby; visitors are invited to join.
                    signedIn ? '/feed' : '/register?next=/feed',
                  ],
                  [
                    'Posts this week',
                    stats.community?.postsThisWeek ?? 0,
                    '📣',
                    'from-amber-500 to-accent',
                    '/feed',
                  ],
                ] as const
              ).map(([label, value, icon, tone, href]) => (
                <Link
                  key={label}
                  href={href as Route}
                  className="nf-card nf-card-hover group relative overflow-hidden p-5"
                >
                  <span
                    aria-hidden
                    className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r opacity-80', tone)}
                  />
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <dt className="text-sm text-muted-foreground">{label}</dt>
                      <dd className="mt-1 text-3xl font-bold tracking-tight sm:text-4xl">
                        <CountUp value={value} />
                      </dd>
                    </div>
                    <span
                      aria-hidden
                      className={cn(
                        'flex size-11 items-center justify-center rounded-xl bg-gradient-to-br text-xl shadow-lg transition group-hover:scale-110',
                        tone,
                      )}
                    >
                      {icon}
                    </span>
                  </div>
                </Link>
              ))}
            </dl>
          </section>
        ) : null}

        {/* Around you right now */}
        {stats?.latest.length || places.length || pulse.length ? (
          <section aria-labelledby="nearby" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
            <SectionHead
              eyebrow="Around you right now"
              title="Jobs, places and people nearby"
              id="nearby"
              action={
                <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
                  Open the job map →
                </Link>
              }
            />
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <div className="nf-card p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold">💼 Just posted</h3>
                    <Link href="/jobs" className="text-xs font-medium text-primary hover:underline">
                      All jobs
                    </Link>
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {(stats?.latest ?? []).slice(0, 4).map((j) => (
                      <JobCardView key={j.id} job={j} />
                    ))}
                  </div>
                </div>
                {places.length ? (
                  <div className="nf-card p-4">
                    <div className="mb-3 flex items-center justify-between">
                      <h3 className="font-semibold">📍 Places and offers nearby</h3>
                      <Link
                        href={'/explore' as Route}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Explore
                      </Link>
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      {places.slice(0, 2).map((pl) => (
                        <ListingCardView key={pl.id} listing={pl} />
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
              <div className="space-y-4">
                {pulse.length ? (
                  <div className="nf-hero relative overflow-hidden rounded-2xl p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="flex items-center gap-2 font-semibold">
                        <span className="relative flex size-2">
                          <span className="animate-nf-ping absolute inline-flex size-full rounded-full bg-emerald-400" />
                          <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
                        </span>
                        Live in the feed
                      </h3>
                      <Link
                        href={'/feed' as Route}
                        className="text-xs font-medium text-violet-200 hover:underline"
                      >
                        Join in
                      </Link>
                    </div>
                    <ul className="mt-3 space-y-2">
                      {pulse.slice(0, 5).map((p) => (
                        <li
                          key={p.id}
                          className="nf-glass flex items-center gap-3 rounded-xl px-3 py-2 text-sm"
                        >
                          <span aria-hidden className="text-lg">
                            {POST_ICON[p.kind]}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate font-medium">
                              {POST_KIND_LABELS[p.kind]}
                            </span>
                            <span className="block truncate text-xs text-white/60">
                              {p.area} · {p.reactions} reactions · {p.comments} comments
                            </span>
                          </span>
                        </li>
                      ))}
                    </ul>
                    <p className="mt-3 text-xs text-white/55">
                      Log in to read posts from people near you.
                    </p>
                  </div>
                ) : (
                  <Link
                    href={'/feed' as Route}
                    className="nf-hero group relative block overflow-hidden rounded-2xl p-5"
                  >
                    <p className="flex items-center gap-2 text-xs font-semibold tracking-wider text-white/80 uppercase">
                      <span aria-hidden className="relative flex size-2">
                        <span className="animate-nf-ping absolute inline-flex size-full rounded-full bg-emerald-300" />
                        <span className="relative inline-flex size-2 rounded-full bg-emerald-300" />
                      </span>
                      Nearby feed
                    </p>
                    <p className="mt-2 text-lg font-bold">Start the conversation near you</p>
                    <p className="mt-1 text-sm text-white/80">
                      Share that you&apos;re hiring, looking for work, or ask your neighbours
                      anything.
                    </p>
                    <span className="mt-4 inline-flex items-center gap-1 rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-primary transition group-hover:gap-2">
                      Open the feed <span aria-hidden>→</span>
                    </span>
                  </Link>
                )}
                <div className="nf-card p-4">
                  <h3 className="font-semibold">⚡ Quick start</h3>
                  <ul className="mt-3 grid gap-2">
                    {QUICK_ACTIONS.map(([href, icon, title, text]) => (
                      <li key={title}>
                        <Link
                          href={href as Route}
                          className="group flex items-center gap-3 rounded-xl border border-transparent p-2 transition hover:border-primary/20 hover:bg-primary/5"
                        >
                          <span
                            aria-hidden
                            className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-primary/15 to-accent/15 text-lg transition group-hover:scale-110"
                          >
                            {icon}
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-sm font-medium group-hover:text-primary">
                              {title}
                            </span>
                            <span className="block truncate text-xs text-muted-foreground">
                              {text}
                            </span>
                          </span>
                          <span
                            aria-hidden
                            className="text-muted-foreground transition group-hover:translate-x-0.5 group-hover:text-primary"
                          >
                            →
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            </div>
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
                    className="nf-card nf-card-hover group flex h-full items-center gap-3 p-4"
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
          <AudienceTabs signedIn={signedIn} />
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
                  'nf-card nf-card-hover group relative overflow-hidden p-6',
                  'wide' in f && f.wide && 'md:col-span-2',
                )}
              >
                <span
                  aria-hidden
                  className="pointer-events-none absolute -top-10 -right-10 size-32 rounded-full bg-primary/5 transition group-hover:bg-primary/10"
                />
                <span
                  aria-hidden
                  className="flex size-11 items-center justify-center rounded-xl bg-gradient-to-br from-primary-soft to-white text-2xl ring-1 ring-primary/10"
                >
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
          <div className="nf-hero relative overflow-hidden rounded-3xl p-8 sm:p-12">
            <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
            <p className="relative text-sm font-semibold tracking-wide text-accent uppercase">
              {openMore.length ? 'Now open' : 'Coming soon'}
            </p>
            <h2
              id="more"
              className="relative mt-2 max-w-2xl text-2xl font-bold tracking-tight sm:text-3xl"
            >
              Everything near you, not just jobs
            </h2>
            <p className="relative mt-3 max-w-2xl text-sm leading-6 text-white/75">
              The same nearby search for local shops, restaurants, places to stay, offers and trips,
              so one app shows what is around you.
            </p>
            <ul className="relative mt-6 flex flex-wrap gap-2">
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
                  className="nf-glass relative inline-flex items-center gap-2 rounded-full px-4 py-2 text-sm"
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
          <div className="nf-hero relative overflow-hidden rounded-3xl px-6 py-14 text-center sm:px-12">
            <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
            <div
              aria-hidden
              className="pointer-events-none absolute -top-20 -right-20 size-72 rounded-full bg-accent/30 blur-3xl"
            />
            <h2 className="relative text-2xl font-bold tracking-tight sm:text-4xl">
              Your next opportunity is around the corner
            </h2>
            <p className="relative mx-auto mt-3 max-w-xl opacity-90">
              {signedIn
                ? 'Pick up where you left off: new matches, messages and posts are waiting.'
                : 'Join free in a minute. Find work nearby, or post your first job today.'}
            </p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href={signedIn ? '/dashboard' : '/register'}
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'bg-surface text-primary hover:bg-primary-soft',
                )}
              >
                {signedIn ? 'Go to your dashboard' : 'Get started free'}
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
