import { apiBase } from './seo';
import type { JobCard } from './types';

export interface BrowsePlace {
  name: string;
  slug: string;
  jobs: number;
}
export interface BrowseCategory {
  slug: string;
  name: string;
  jobs: number;
}
export interface BrowseList {
  jobs: JobCard[];
  total: number;
  page: number;
  pages: number;
}

const REVALIDATE = 300;

async function get<T>(path: string): Promise<T | null> {
  const res = await fetch(`${apiBase()}${path}`, {
    headers: { accept: 'application/json' },
    next: { revalidate: REVALIDATE },
    signal: AbortSignal.timeout(5000),
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: T }).data;
}

export const browseIndex = () =>
  get<{ places: BrowsePlace[]; categories: BrowseCategory[] }>('/browse');

export const browsePlace = (slug: string, page: number) =>
  get<BrowseList & { place: BrowsePlace }>(
    `/browse/places/${encodeURIComponent(slug)}?page=${page}`,
  );

export const browseCategory = (slug: string, page: number) =>
  get<BrowseList & { category: { slug: string; name: string } }>(
    `/browse/categories/${encodeURIComponent(slug)}?page=${page}`,
  );

/** `?page=` as a whole number from 1 to 500, else 1. */
export function pageParam(p: string | string[] | undefined): number {
  const n = Number(Array.isArray(p) ? p[0] : p);
  return Number.isInteger(n) && n >= 1 && n <= 500 ? n : 1;
}

/** Same rule as the API: "Nawalparasi West" -> "nawalparasi-west". */
export function placeSlug(name: string): string {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}
