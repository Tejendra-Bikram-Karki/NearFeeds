import { apiBase } from './seo';
import type { ListingPage, PublicListing, Sector } from './types';

async function get<T>(path: string, revalidate = 60): Promise<T | null> {
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { accept: 'application/json' },
    next: { revalidate },
    signal: AbortSignal.timeout(4000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: T }).data;
}

/** Open sectors, for server components. */
export const openSectors = () => get<Sector[]>('/sectors');

export const sectorWithCategories = (slug: string) =>
  get<Sector & { categories: { id: string; slug: string; name: string }[] }>(
    `/sectors/${encodeURIComponent(slug)}`,
  );

/** Sectors we plan to open, shown as "coming soon" until an admin switches them on. */
export const PLANNED_SECTORS = [
  { slug: 'shops', name: 'Shops nearby', icon: 'store' },
  { slug: 'restaurants', name: 'Restaurants', icon: 'utensils' },
  { slug: 'stays', name: 'Hotels and stays', icon: 'bed' },
  { slug: 'offers', name: 'Offers and discounts', icon: 'tag' },
  { slug: 'tours', name: 'Tours and travel', icon: 'map' },
] as const;

/** The first page of an open sector's live listings, newest first. */
export async function sectorListings(
  slug: string,
  opts: { category?: string | undefined; page?: number } = {},
): Promise<ListingPage | null> {
  const params = new URLSearchParams();
  if (opts.category) params.set('category', opts.category);
  if (opts.page && opts.page > 1) params.set('page', String(opts.page));
  const res = await fetch(
    `${apiBase()}/explore/${encodeURIComponent(slug)}/listings${params.size ? `?${params}` : ''}`,
    {
      headers: { accept: 'application/json' },
      next: { revalidate: 60 },
      signal: AbortSignal.timeout(4000),
    },
  ).catch(() => null);
  if (!res?.ok) return null;
  return (await res.json()) as ListingPage;
}

export const publicListing = (id: string) =>
  get<PublicListing>(`/listings/${encodeURIComponent(id)}`);
