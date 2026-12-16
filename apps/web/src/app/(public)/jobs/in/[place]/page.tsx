import { missingOrOffline } from '@/components/missing-or-offline';
import type { Metadata } from 'next';
import { BrowseView } from '../../../../../components/browse-view';
import { browseIndex, browsePlace, pageParam } from '../../../../../lib/browse';

export const revalidate = 300;

type Props = {
  params: Promise<{ place: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { place } = await params;
  const page = pageParam((await searchParams).page);
  const data = await browsePlace(place, page);
  if (!data) return { title: 'Place not found', robots: { index: false } };
  const name = data.place.name;
  const path = `/jobs/in/${data.place.slug}${page > 1 ? `?page=${page}` : ''}`;
  return {
    title: `Jobs in ${name}${page > 1 ? ` (page ${page})` : ''}`,
    description: `${data.total} open jobs in ${name}. Full-time, part-time and on-site work near you, ranked by distance. Apply free on NearFeeds.`,
    alternates: { canonical: path },
    // An empty list is thin content; keep it out of the index until jobs arrive.
    robots: data.total === 0 ? { index: false, follow: true } : undefined,
    openGraph: { title: `Jobs in ${name} | NearFeeds`, url: path },
  };
}

export default async function JobsInPlace({ params, searchParams }: Props) {
  const { place } = await params;
  const page = pageParam((await searchParams).page);
  const [data, index] = await Promise.all([browsePlace(place, page), browseIndex()]);
  if (!data) return missingOrOffline();
  const name = data.place.name;
  const otherPlaces = (index?.places ?? [])
    .filter((p) => p.jobs > 0 && p.slug !== data.place.slug)
    .sort((a, b) => b.jobs - a.jobs)
    .slice(0, 16);
  const categories = (index?.categories ?? []).filter((c) => c.jobs > 0).slice(0, 16);
  return (
    <BrowseView
      path={`/jobs/in/${data.place.slug}`}
      crumbs={[
        { name: 'Home', path: '/' },
        { name: 'Jobs', path: '/jobs' },
        { name: `Jobs in ${name}`, path: `/jobs/in/${data.place.slug}` },
      ]}
      heading={`Jobs in ${name}`}
      intro={`The newest openings from businesses in ${name}. Search by distance to see what is within walking or riding range of your home.`}
      list={data}
      searchHref={`/jobs?near=${encodeURIComponent(name)}`}
      related={[
        {
          title: 'Jobs in other places',
          links: otherPlaces.map((p) => ({
            label: `Jobs in ${p.name}`,
            href: `/jobs/in/${p.slug}`,
            count: p.jobs,
          })),
        },
        {
          title: 'Jobs by category',
          links: categories.map((c) => ({
            label: c.name,
            href: `/jobs/category/${c.slug}`,
            count: c.jobs,
          })),
        },
      ]}
    />
  );
}
