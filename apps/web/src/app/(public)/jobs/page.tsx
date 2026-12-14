import type { Metadata } from 'next';
import { SiteHeader } from '../../../components/site-header';
import { JobSearch } from './job-search';

type Search = { searchParams: Promise<{ q?: string | string[] }> };

function keyword(q: string | string[] | undefined): string {
  return (Array.isArray(q) ? q[0] : q)?.trim().slice(0, 100) ?? '';
}

export async function generateMetadata({ searchParams }: Search): Promise<Metadata> {
  const q = keyword((await searchParams).q);
  return {
    title: q ? `${q} jobs near you` : 'Find jobs near you',
    description: q
      ? `Search ${q} jobs within a few kilometres of any place in Nepal, ranked by fit and distance.`
      : 'Search jobs within a few kilometres of any place in Nepal, ranked by fit and distance.',
    // One canonical list page; keyword variants are not separate pages.
    alternates: { canonical: '/jobs' },
  };
}

export default async function JobsPage({ searchParams }: Search) {
  const query = keyword((await searchParams).q);
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <JobSearch initialQuery={query} />
      </main>
    </div>
  );
}
