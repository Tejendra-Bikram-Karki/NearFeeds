import { apiBase } from './seo';
import type { Sector } from './types';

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
