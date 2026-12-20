import { missingOrOffline } from '@/components/missing-or-offline';
import { isBusinessKind, SECTOR_EMOJI } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { SiteFooter } from '../../../../components/site-footer';
import { SiteHeader } from '../../../../components/site-header';
import { jsonLdString, siteUrl } from '../../../../lib/seo';
import { openSectors, sectorListings, sectorWithCategories } from '../../../../lib/sectors';
import { ExploreSearch } from './explore-search';

export const revalidate = 60;

const chip = (on: boolean) =>
  `inline-block rounded-full border px-4 py-2 text-sm font-medium transition ${
    on
      ? 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-md shadow-primary/30'
      : 'border-border bg-surface hover:border-primary/40 hover:bg-primary/5'
  }`;

type Props = {
  params: Promise<{ sector: string }>;
  searchParams: Promise<{ category?: string | string[] }>;
};

const one = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { sector } = await params;
  const s = await sectorWithCategories(sector);
  if (!s) return { title: 'Not found', robots: { index: false } };
  return {
    title: `${s.name} near you`,
    description: `${s.description ?? s.name} Find ${s.name.toLowerCase()} near you on NearFeeds.`,
    alternates: { canonical: `/explore/${s.slug}` },
  };
}

export default async function SectorPage({ params, searchParams }: Props) {
  const { sector } = await params;
  if (sector === 'jobs') redirect('/jobs');
  if (sector === 'walk') redirect('/walk');
  if (sector === 'earn') redirect('/earn');
  if (sector === 'events') redirect('/events');
  const s = await sectorWithCategories(sector);
  if (!s) return missingOrOffline();
  const siblings = ((await openSectors()) ?? []).filter((x) => isBusinessKind(x.kind));
  const wanted = one((await searchParams).category);
  const category = s.categories.find((c) => c.slug === wanted);
  const listable = isBusinessKind(s.kind);
  const first = listable ? await sectorListings(s.slug, { category: category?.slug }) : null;
  const itemList = first?.data.length
    ? {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: `${s.name} on NearFeeds`,
        itemListElement: first.data.map((l, i) => ({
          '@type': 'ListItem',
          position: i + 1,
          url: `${siteUrl()}/explore/${s.slug}/${l.id}`,
          name: l.title,
        })),
      }
    : null;
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="explore" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <section className="nf-hero relative overflow-hidden rounded-3xl px-6 py-8 shadow-xl shadow-primary/10 sm:px-10">
          <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
          <div className="relative">
            <nav aria-label="Breadcrumb" className="text-sm text-white/60">
              <Link href="/explore" className="hover:text-white">
                Explore
              </Link>{' '}
              / <span className="text-white">{s.name}</span>
            </nav>
            <div className="mt-4 flex items-center gap-4">
              <span
                aria-hidden
                className="nf-glass flex size-16 shrink-0 items-center justify-center rounded-2xl text-3xl"
              >
                {SECTOR_EMOJI[s.icon ?? ''] ?? '📍'}
              </span>
              <div>
                <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">
                  {s.name} <span className="nf-gradient-text">near you</span>
                </h1>
                {s.description ? <p className="mt-1 text-white/75">{s.description}</p> : null}
              </div>
            </div>
            {siblings.length > 1 ? (
              <nav
                aria-label="Nearby places"
                className="mt-6 -mx-1 flex gap-1.5 overflow-x-auto pb-1"
              >
                {siblings.map((x) => (
                  <Link
                    key={x.slug}
                    href={`/explore/${x.slug}` as Route}
                    aria-current={x.slug === s.slug ? 'page' : undefined}
                    className={`flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium transition ${
                      x.slug === s.slug
                        ? 'bg-white text-[#2a1170] shadow-md'
                        : 'nf-glass text-white/85 hover:bg-white/15 hover:text-white'
                    }`}
                  >
                    <span aria-hidden>{SECTOR_EMOJI[x.icon ?? ''] ?? '📍'}</span>
                    {x.name}
                  </Link>
                ))}
              </nav>
            ) : null}
          </div>
        </section>
        {s.categories.length ? (
          <ul aria-label="Categories" className="mt-8 flex flex-wrap gap-2">
            <li>
              <Link
                href={`/explore/${s.slug}` as Route}
                aria-current={category ? undefined : 'page'}
                className={chip(!category)}
              >
                All
              </Link>
            </li>
            {s.categories.map((c) => (
              <li key={c.id}>
                <Link
                  href={`/explore/${s.slug}?category=${c.slug}` as Route}
                  aria-current={category?.slug === c.slug ? 'page' : undefined}
                  className={chip(category?.slug === c.slug)}
                >
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        ) : null}
        {itemList ? (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: jsonLdString(itemList) }}
          />
        ) : null}
        {first ? (
          <div className="mt-8">
            <ExploreSearch
              key={category?.slug ?? 'all'}
              sector={s.slug}
              sectorName={s.name}
              category={category?.slug}
              initial={first}
            />
          </div>
        ) : null}
        <div className="nf-hero relative mt-12 overflow-hidden rounded-3xl p-10 text-center">
          <p className="text-xl font-bold">
            {first?.total
              ? `Own a business in ${s.name.toLowerCase()}?`
              : 'Be the first to list here'}
          </p>
          <p className="mx-auto mt-1 max-w-xl text-sm text-white/75">
            Add your {s.name.toLowerCase()} from your NearFeeds business account. It is free, and
            people nearby find you first.
          </p>
          <Link
            href="/employer"
            className={`${buttonVariants()} mt-5 border-0 bg-gradient-to-r from-primary to-accent shadow-lg shadow-primary/30`}
          >
            List your business
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
