import type { Metadata } from 'next';
import { SiteHeader } from '../../../components/site-header';
import { type InitialPlace, JobSearch } from './job-search';

type Param = string | string[] | undefined;
type Search = {
  searchParams: Promise<{ q?: Param; category?: Param; near?: Param; lat?: Param; lng?: Param }>;
};

function keyword(q: Param, max = 100): string {
  return (Array.isArray(q) ? q[0] : q)?.trim().slice(0, max) ?? '';
}

/** `?lat=&lng=` (from "use my location") or `?near=Pokhara` (a town to look up). */
function place(p: Awaited<Search['searchParams']>): InitialPlace {
  const lat = Number(keyword(p.lat, 20));
  const lng = Number(keyword(p.lng, 20));
  if (
    keyword(p.lat) &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    Math.abs(lat) <= 90 &&
    Math.abs(lng) <= 180
  ) {
    return { lat, lng, label: 'Your location' };
  }
  const near = keyword(p.near, 60);
  return near.length >= 2 ? { name: near } : null;
}

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const q = keyword((await searchParams).q);
  return {
    title: q ? `${q} jobs near you` : 'Find jobs near you',
    description: q
      ? `Search ${q} jobs within a few kilometres of any place in the world, ranked by fit and distance.`
      : 'Search jobs within a few kilometres of any place in the world, ranked by fit and distance.',
    // One canonical list page; keyword variants are not separate pages.
    alternates: { canonical: '/jobs' },
  };
}

export default async function JobsPage({ searchParams }: Search) {
  const params = await searchParams;
  const query = keyword(params.q);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="jobs" />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <JobSearch
          initialQuery={query}
          initialCategory={keyword(params.category, 60)}
          initialPlace={place(params)}
        />
      </main>
    </div>
  );
}
