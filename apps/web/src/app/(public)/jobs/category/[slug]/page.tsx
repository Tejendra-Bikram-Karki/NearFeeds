import { missingOrOffline } from '@/components/missing-or-offline';
import type { Metadata } from 'next';
import { BrowseView } from '../../../../../components/browse-view';
import { browseCategory, browseIndex, pageParam } from '../../../../../lib/browse';

export const revalidate = 300;

type Props = {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ page?: string | string[] }>;
};

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { slug } = await params;
  const page = pageParam((await searchParams).page);
  const data = await browseCategory(slug, page);
  if (!data) return { title: 'Category not found', robots: { index: false } };
  const name = data.category.name;
  const path = `/jobs/category/${data.category.slug}${page > 1 ? `?page=${page}` : ''}`;
  return {
    title: `${name} jobs${page > 1 ? ` (page ${page})` : ''}`,
    description: `${data.total} open ${name.toLowerCase()} jobs near you, ranked by distance. Apply free on NearFeeds.`,
    alternates: { canonical: path },
    robots: data.total === 0 ? { index: false, follow: true } : undefined,
    openGraph: { title: `${name} jobs | NearFeeds`, url: path },
  };
}

export default async function JobsInCategory({ params, searchParams }: Props) {
  const { slug } = await params;
  const page = pageParam((await searchParams).page);
  const [data, index] = await Promise.all([browseCategory(slug, page), browseIndex()]);
  if (!data) return missingOrOffline();
  const name = data.category.name;
  const places = (index?.places ?? [])
    .filter((p) => p.jobs > 0)
    .sort((a, b) => b.jobs - a.jobs)
    .slice(0, 16);
  const others = (index?.categories ?? [])
    .filter((c) => c.jobs > 0 && c.slug !== data.category.slug)
    .slice(0, 16);
  return (
    <BrowseView
      path={`/jobs/category/${data.category.slug}`}
      crumbs={[
        { name: 'Home', path: '/' },
        { name: 'Jobs', path: '/jobs' },
        { name: `${name} jobs`, path: `/jobs/category/${data.category.slug}` },
      ]}
      heading={`${name} jobs`}
      intro={`Open ${name.toLowerCase()} positions from verified and growing businesses. Search by distance to find the ones closest to you.`}
      list={data}
      searchHref={`/jobs?category=${data.category.slug}`}
      related={[
        {
          title: 'Jobs by place',
          links: places.map((p) => ({
            label: `Jobs in ${p.name}`,
            href: `/jobs/in/${p.slug}`,
            count: p.jobs,
          })),
        },
        {
          title: 'Other categories',
          links: others.map((c) => ({
            label: c.name,
            href: `/jobs/category/${c.slug}`,
            count: c.jobs,
          })),
        },
      ]}
    />
  );
}
