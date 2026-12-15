import { isBusinessKind, SECTOR_EMOJI } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SiteFooter } from '../../../../components/site-footer';
import { SiteHeader } from '../../../../components/site-header';
import { jsonLdString, siteUrl } from '../../../../lib/seo';
import { openSectors, sectorListings, sectorWithCategories } from '../../../../lib/sectors';
import { ExploreSearch } from './explore-search';

export const revalidate = 60;

const chip = (on: boolean) =>
  `inline-block rounded-full border px-4 py-2 text-sm transition ${
    on
      ? 'border-primary bg-primary text-primary-foreground'
      : 'border-border bg-surface hover:border-primary/40'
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
  const s = await sectorWithCategories(sector);
  if (!s) notFound();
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
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <Link href="/explore" className="hover:text-foreground">
            Explore
          </Link>{' '}
          / <span className="text-foreground">{s.name}</span>
        </nav>
        {siblings.length > 1 ? (
          <nav aria-label="Nearby places" className="mt-4 -mx-1 flex gap-1 overflow-x-auto pb-1">
            {siblings.map((x) => (
              <Link
                key={x.slug}
                href={`/explore/${x.slug}` as Route}
                aria-current={x.slug === s.slug ? 'page' : undefined}
                className={`flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium transition ${
                  x.slug === s.slug
                    ? 'bg-foreground text-background'
                    : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                }`}
              >
                <span aria-hidden>{SECTOR_EMOJI[x.icon ?? ''] ?? '📍'}</span>
                {x.name}
              </Link>
            ))}
          </nav>
        ) : null}
        <div className="mt-4 flex items-center gap-4">
          <span
            aria-hidden
            className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-3xl"
          >
            {SECTOR_EMOJI[s.icon ?? ''] ?? '📍'}
          </span>
          <div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{s.name} near you</h1>
            {s.description ? <p className="mt-1 text-muted-foreground">{s.description}</p> : null}
          </div>
        </div>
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
        <div className="mt-10 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="font-semibold">
            {first?.total
              ? `Own a business in ${s.name.toLowerCase()}?`
              : 'Be the first to list here'}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Add your {s.name.toLowerCase()} from your NearFeeds business account. It is free, and
            people nearby find you first.
          </p>
          <Link href="/employer" className={`${buttonVariants()} mt-4`}>
            List your business
          </Link>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
