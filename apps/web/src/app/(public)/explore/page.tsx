import { isBusinessKind, SECTOR_EMOJI } from '@nearfeeds/constants';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { ListingCardView } from '../../../components/listing-card';
import { SiteFooter } from '../../../components/site-footer';
import { SiteHeader } from '../../../components/site-header';
import { PLANNED_SECTORS, openSectors, sectorListings } from '../../../lib/sectors';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Explore what is near you',
  description:
    'Jobs, shops, restaurants, stays, offers and trips near you on NearFeeds, all in one nearby search.',
  alternates: { canonical: '/explore' },
};

export default async function ExplorePage() {
  const open = (await openSectors()) ?? [];
  const openSlugs = new Set(open.map((s) => s.slug));
  const soon = PLANNED_SECTORS.filter((s) => !openSlugs.has(s.slug));
  // How much is live in each business sector, and the newest listings across them.
  const pages = await Promise.all(
    open
      .filter((s) => isBusinessKind(s.kind))
      .map(async (s) => [s, await sectorListings(s.slug)] as const),
  );
  const counts = new Map(pages.map(([s, page]) => [s.slug, page?.total ?? 0]));
  const fresh = pages
    .flatMap(([, page]) => page?.data.slice(0, 4) ?? [])
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? ''))
    .slice(0, 6);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="explore" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Explore near you</h1>
        <p className="mt-2 max-w-2xl text-muted-foreground">
          One nearby search for everything around you.
        </p>
        <ul className="mt-8 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {open.map((s) => (
            <li key={s.slug}>
              <Link
                href={
                  (s.slug === 'jobs'
                    ? '/jobs'
                    : s.slug === 'walk' || s.slug === 'earn'
                      ? `/${s.slug}`
                      : `/explore/${s.slug}`) as Route
                }
                className="group flex h-full items-start gap-4 rounded-2xl border border-border bg-surface p-5 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5"
              >
                <span
                  aria-hidden
                  className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-2xl transition group-hover:scale-110"
                >
                  {SECTOR_EMOJI[s.icon ?? ''] ?? '📍'}
                </span>
                <span>
                  <span className="flex items-center gap-2 font-semibold">
                    {s.name}
                    {counts.get(s.slug) ? (
                      <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                        {counts.get(s.slug)!.toLocaleString('en-IN')} live
                      </span>
                    ) : null}
                  </span>
                  <span className="mt-1 block text-sm text-muted-foreground">{s.description}</span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
        {fresh.length ? (
          <section aria-labelledby="fresh" className="mt-12">
            <h2 id="fresh" className="text-lg font-semibold">
              Just added
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              New places, offers and trips. Open a sector to search near you or see them on a map.
            </p>
            <ul className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {fresh.map((l) => (
                <li key={l.id}>
                  <ListingCardView listing={l} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        {soon.length ? (
          <section aria-labelledby="soon" className="mt-12">
            <h2 id="soon" className="text-lg font-semibold">
              Coming soon
            </h2>
            <ul className="mt-3 flex flex-wrap gap-2">
              {soon.map((s) => (
                <li
                  key={s.slug}
                  className="inline-flex items-center gap-2 rounded-full border border-dashed border-border px-4 py-2 text-sm text-muted-foreground"
                >
                  <span aria-hidden>{SECTOR_EMOJI[s.icon]}</span>
                  {s.name}
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
