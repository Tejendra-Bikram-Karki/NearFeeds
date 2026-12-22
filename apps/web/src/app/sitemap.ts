import { serverData } from '@/lib/server-api';
import { paymentsOpen } from '@/lib/payments-server';
import type { MetadataRoute } from 'next';
import { browseIndex } from '@/lib/browse';
import { openSectors } from '@/lib/sectors';
import { siteUrl } from '@/lib/seo';

/** Rebuilt at most once an hour. */
export const revalidate = 3600;

interface Entries {
  jobs: { id: string; updatedAt: string }[];
  organizations: { slug: string; updatedAt: string }[];
}

async function entries(): Promise<Entries> {
  return (await serverData<Entries>('/sitemap', { revalidate })) ?? { jobs: [], organizations: [] };
}

async function listings(): Promise<{ id: string; updatedAt: string; sector: { slug: string } }[]> {
  return (
    (await serverData<Awaited<ReturnType<typeof listings>>>('/listings/sitemap', { revalidate })) ??
    []
  );
}

async function pages(): Promise<{ slug: string; updatedAt: string }[]> {
  return (await serverData<{ slug: string; updatedAt: string }[]>('/pages', { revalidate })) ?? [];
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const base = siteUrl();
  const [{ jobs, organizations }, index, sectors, places, cms, payments] = await Promise.all([
    entries(),
    browseIndex(),
    openSectors(),
    listings(),
    pages(),
    paymentsOpen(),
  ]);
  return [
    { url: `${base}/`, changeFrequency: 'daily', priority: 1 },
    { url: `${base}/jobs`, changeFrequency: 'hourly', priority: 0.9 },
    { url: `${base}/explore`, changeFrequency: 'weekly', priority: 0.7 },
    ...(payments
      ? [{ url: `${base}/pricing`, changeFrequency: 'monthly' as const, priority: 0.5 }]
      : []),
    ...cms.map((p) => ({
      url: `${base}/p/${p.slug}`,
      lastModified: new Date(p.updatedAt),
      changeFrequency: 'monthly' as const,
      priority: 0.3,
    })),
    ...(sectors ?? [])
      .filter((x) => x.slug !== 'jobs')
      .map((x) => ({
        url: `${base}/explore/${x.slug}`,
        changeFrequency: 'daily' as const,
        priority: 0.7,
      })),
    // Landing lists with jobs in them; empty ones are noindex.
    ...(index?.places ?? [])
      .filter((p) => p.jobs > 0)
      .map((p) => ({
        url: `${base}/jobs/in/${p.slug}`,
        changeFrequency: 'daily' as const,
        priority: 0.85,
      })),
    ...(index?.categories ?? [])
      .filter((c) => c.jobs > 0)
      .map((c) => ({
        url: `${base}/jobs/category/${c.slug}`,
        changeFrequency: 'daily' as const,
        priority: 0.85,
      })),
    ...jobs.map((j) => ({
      url: `${base}/jobs/${j.id}`,
      lastModified: new Date(j.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.8,
    })),
    ...places.map((l) => ({
      url: `${base}/explore/${l.sector.slug}/${l.id}`,
      lastModified: new Date(l.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.75,
    })),
    ...organizations.map((o) => ({
      url: `${base}/companies/${o.slug}`,
      lastModified: new Date(o.updatedAt),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    })),
  ];
}
