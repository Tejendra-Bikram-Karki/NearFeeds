import { SECTOR_EMOJI } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { SiteFooter } from '../../../../components/site-footer';
import { SiteHeader } from '../../../../components/site-header';
import { sectorWithCategories } from '../../../../lib/sectors';

export const revalidate = 60;

type Props = { params: Promise<{ sector: string }> };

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

export default async function SectorPage({ params }: Props) {
  const { sector } = await params;
  if (sector === 'jobs') redirect('/jobs');
  const s = await sectorWithCategories(sector);
  if (!s) notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <Link href="/explore" className="hover:text-foreground">
            Explore
          </Link>{' '}
          / <span className="text-foreground">{s.name}</span>
        </nav>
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
            {s.categories.map((c) => (
              <li
                key={c.id}
                className="rounded-full border border-border bg-surface px-4 py-2 text-sm"
              >
                {c.name}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-8 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
          <p className="font-semibold">Listings are opening soon</p>
          <p className="mt-1 text-sm text-muted-foreground">
            Businesses can add their {s.name.toLowerCase()} from their NearFeeds business account.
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
