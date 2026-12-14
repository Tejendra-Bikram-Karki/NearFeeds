import type { MetadataRoute } from 'next';
import { apiBase, siteUrl } from '@/lib/seo';

/** Rebuilt at most once an hour. */
export const revalidate = 3600;

interface Entries {
  jobs: { id: string; updatedAt: string }[];
  organizations: { slug: string; updatedAt: string }[];
}

async function entries(): Promise<Entries> {
  const res = await fetch(`${apiBase()}/sitemap`, {
    headers: { accept: 'application/json' },
    next: { revalidate },
  }).catch(() => null);
  if (!res?.ok) return { jobs: [], organizations: [] };
  return ((await res.json()) as { data: Entries }).data;
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const { jobs, organizations } = await entries();
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/jobs`, changeFrequency: 'hourly', priority: 0.9 },
    ...jobs.map((j) => ({
      url: `${base}/jobs/${j.id}`,
      lastModified: new Date(j.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...organizations.map((o) => ({
      url: `${base}/companies/${o.slug}`,
      lastModified: new Date(o.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}
