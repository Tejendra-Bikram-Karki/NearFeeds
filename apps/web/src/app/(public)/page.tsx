import { Icon, type IconName, sectorIcon } from '@/components/icon';
import { serverData } from '@/lib/server-api';
import { APP_NAME, APP_TAGLINE, POST_KIND_LABELS } from '@nearfeeds/constants';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { JobCardView } from '../../components/job-card';
import { ListingCardView } from '../../components/listing-card';
import { SiteFooter } from '../../components/site-footer';
import { SiteHeader } from '../../components/site-header';
import { placeSlug } from '../../lib/browse';
import { PLANNED_SECTORS, openSectors, sectorListings } from '../../lib/sectors';
import type { JobCard, ListingCard } from '../../lib/types';
import { jsonLdString, siteUrl } from '@/lib/seo';
import { AudienceTabs } from './home/audience-tabs';
import { LiveBoard, type PulseItem } from './home/live-board';
import { SearchConsole } from './home/search-console';
import { hasSessionCookie } from '../../lib/session';

// Job counts and the signed-in state change, so this page renders per request.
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

const QUICK_ACTIONS: [string, string, string][] = [
  ['/profile', 'Build your profile', 'Employers nearby can find you'],
  ['/employer', 'Post a job', 'Shown first to people who live close'],
  ['/employer', 'Find candidates', 'Search job seekers around your branch'],
  ['/employer', 'List your business', 'Appear when people search the area'],
];

const CATEGORY_ICONS: Record<string, IconName> = {
  'accounting-finance': 'chart',
  administration: 'folder',
  agriculture: 'wheat',
  'banking-insurance': 'landmark',
  'beauty-wellness': 'scissors',
  'cleaning-housekeeping': 'brush',
  'construction-engineering': 'hard-hat',
  'customer-service': 'headphones',
  'delivery-driving': 'bike',
  'design-media': 'palette',
  'education-teaching': 'book-open',
  healthcare: 'stethoscope',
  'hospitality-tourism': 'bed',
  'human-resources': 'handshake',
  'it-software': 'laptop',
  legal: 'scale',
  manufacturing: 'factory',
  'ngo-development': 'heart',
  'retail-shop': 'shopping-bag',
  'sales-marketing': 'megaphone',
  security: 'shield',
};

const FEATURES = [
  [
    'Search by distance',
    'Every job shows how far away it is. Start at 1 km and widen to the whole district.',
  ],
  [
    'Screening questions',
    'Employers can ask a few questions first, so they see early who meets the requirements.',
  ],
  ['Your profile', 'Add your photo, experience and skills, and choose who can see them.'],
  ['Feed and messages', 'Post to people in your area and message employers directly.'],
  ['Saved jobs', 'Keep a list and apply later.'],
  [
    'Privacy',
    'We never track you in the background. Employers get your contact details when you apply.',
  ],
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
    'Create an organization, add your branches and post a job for each one. Jobs from verified businesses appear straight away. We check the others first.',
  ],
  [
    'Does NearFeeds use AI to judge applicants?',
    'Only if an employer turns it on. It then gives a second opinion from anonymised facts, never names, contact details or photos, and people always make the decision.',
  ],
] as const;

const count = (n: number, one: string, many = `${one}s`) =>
  `${n.toLocaleString('en-IN')} ${n === 1 ? one : many}`;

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
          <div className="relative mx-auto grid max-w-6xl gap-12 px-4 pt-10 pb-16 sm:px-6 sm:pt-16 lg:grid-cols-[1.2fr_1fr] lg:items-center">
            <div>
              <h1 className="text-3xl font-bold tracking-tight text-balance sm:text-5xl">
                Find work near you.
                <br />
                Hire people around you.
              </h1>
              <p className="mt-4 max-w-xl text-lg text-muted-foreground">
                Search jobs by distance, see who is hiring in your area and apply from your phone.
              </p>
              <SearchConsole
                places={businessSectors.map((x) => ({ slug: x.slug, name: x.name }))}
              />
              {stats ? (
                <p className="mt-6 text-sm text-muted-foreground">
                  <Link href="/jobs" className="font-medium text-foreground hover:underline">
                    {count(stats.liveJobs, 'open job')}
                  </Link>{' '}
                  from {count(stats.companies, 'company', 'companies')}
                  {stats.community?.postsThisWeek ? (
                    <>
                      , and{' '}
                      <Link
                        href={'/feed' as Route}
                        className="font-medium text-foreground hover:underline"
                      >
                        {count(stats.community.postsThisWeek, 'post')}
                      </Link>{' '}
                      in the feed this week
                    </>
                  ) : null}
                  .
                </p>
              ) : null}
            </div>
            <LiveBoard jobs={stats?.latest ?? []} places={places} pulse={pulse} />
          </div>
        </section>

        {/* New nearby */}
        {stats?.latest.length || places.length || pulse.length ? (
          <section aria-labelledby="nearby" className="mx-auto max-w-6xl px-4 pt-16 sm:px-6">
            <div className="flex flex-wrap items-end justify-between gap-3">
              <h2 id="nearby" className="text-2xl font-bold tracking-tight sm:text-3xl">
                New on NearFeeds
              </h2>
              <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
                See jobs on the map
              </Link>
            </div>
            <div className="mt-6 grid gap-4 lg:grid-cols-3">
              <div className="space-y-4 lg:col-span-2">
                <div className="nf-card p-4">
                  <div className="mb-3 flex items-center justify-between">
                    <h3 className="font-semibold">Latest jobs</h3>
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
                      <h3 className="font-semibold">Places and offers</h3>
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
                  <div className="nf-card p-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">Recent posts</h3>
                      <Link
                        href={'/feed' as Route}
                        className="text-xs font-medium text-primary hover:underline"
                      >
                        Open the feed
                      </Link>
                    </div>
                    <ul className="mt-2 divide-y divide-border">
                      {pulse.slice(0, 5).map((p) => (
                        <li key={p.id} className="py-2.5 text-sm">
                          <span className="block truncate font-medium">
                            {POST_KIND_LABELS[p.kind]} in {p.area}
                          </span>
                          <span className="block truncate text-xs text-muted-foreground">
                            {count(p.reactions, 'reaction')}, {count(p.comments, 'comment')}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {signedIn ? null : (
                      <p className="mt-2 text-xs text-muted-foreground">
                        Log in to read posts from people near you.
                      </p>
                    )}
                  </div>
                ) : (
                  <Link href={'/feed' as Route} className="nf-card nf-card-hover block p-4">
                    <p className="font-semibold">Nearby feed</p>
                    <p className="mt-1 text-sm text-muted-foreground">
                      No posts yet. Say that you are hiring or looking for work, or ask your
                      neighbours a question.
                    </p>
                  </Link>
                )}
                <div className="nf-card p-4">
                  <h3 className="font-semibold">Get started</h3>
                  <ul className="mt-2 divide-y divide-border">
                    {QUICK_ACTIONS.map(([href, title, text]) => (
                      <li key={title}>
                        <Link href={href as Route} className="group block py-2.5">
                          <span className="block text-sm font-medium group-hover:text-primary group-hover:underline">
                            {title}
                          </span>
                          <span className="block text-xs text-muted-foreground">{text}</span>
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
              <h2 id="categories" className="text-2xl font-bold tracking-tight sm:text-3xl">
                Jobs by category
              </h2>
              <Link href="/jobs" className="text-sm font-medium text-primary hover:underline">
                See all jobs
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
                      className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-xl text-primary"
                    >
                      <Icon name={CATEGORY_ICONS[c.slug] ?? 'briefcase'} />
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
          <h2 id="how-title" className="mb-6 text-2xl font-bold tracking-tight sm:text-3xl">
            How it works
          </h2>
          <AudienceTabs signedIn={signedIn} />
        </section>

        {/* Features */}
        <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <h2 id="features" className="text-2xl font-bold tracking-tight sm:text-3xl">
            What you can do here
          </h2>
          <dl className="mt-6 grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {FEATURES.map(([title, body]) => (
              <div key={title} className="border-t border-border pt-4">
                <dt className="font-semibold">{title}</dt>
                <dd className="mt-1 text-sm leading-6 text-muted-foreground">{body}</dd>
              </div>
            ))}
          </dl>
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
                    <Icon name="map-pin" />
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
          <h2 id="more" className="text-2xl font-bold tracking-tight sm:text-3xl">
            {openMore.length ? 'Also on NearFeeds' : 'Coming later'}
          </h2>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-muted-foreground">
            Search shops, restaurants, places to stay, offers and trips the same way: by how far
            they are from you.
          </p>
          <ul className="mt-5 flex flex-wrap gap-2">
            {openMore.map((x) => (
              <li key={x.slug}>
                <Link
                  href={`/explore/${x.slug}` as Route}
                  className="inline-flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium hover:border-primary/40 hover:text-primary"
                >
                  <Icon name={sectorIcon(x.icon)} className="text-primary" />
                  {x.name}
                </Link>
              </li>
            ))}
            {soon.map((x) => (
              <li
                key={x.slug}
                className="inline-flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-2 text-sm text-muted-foreground"
              >
                <Icon name={sectorIcon(x.icon)} />
                {x.name} (soon)
              </li>
            ))}
          </ul>
        </section>

        {/* FAQ */}
        <section aria-labelledby="faq" className="mx-auto max-w-6xl px-4 pt-20 sm:px-6">
          <h2 id="faq" className="text-2xl font-bold tracking-tight sm:text-3xl">
            Common questions
          </h2>
          <div className="mt-6 max-w-3xl divide-y divide-border rounded-2xl border border-border bg-surface">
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
          <div className="nf-hero relative overflow-hidden rounded-2xl px-6 py-14 text-center sm:px-12">
            <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">
              {signedIn ? 'Back to your account' : 'Looking for work, or hiring?'}
            </h2>
            <p className="mx-auto mt-3 max-w-xl text-white/85">
              {signedIn
                ? 'See your applications, messages and new jobs near you.'
                : 'An account is free, for job seekers and for employers.'}
            </p>
            <div className="relative mt-8 flex flex-wrap justify-center gap-3">
              <Link
                href={signedIn ? '/dashboard' : '/register'}
                className={cn(
                  buttonVariants({ size: 'lg' }),
                  'bg-surface text-primary hover:bg-primary-soft',
                )}
              >
                {signedIn ? 'Go to your dashboard' : 'Create an account'}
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

      <SiteFooter />
    </div>
  );
}
