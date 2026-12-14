import { cache } from 'react';
import { apiBase } from '@/lib/seo';
import type { PublicJob } from '@/lib/types';

/** One public job, shared by the page, its metadata and its share image. */
export const loadPublicJob = cache(async (id: string): Promise<PublicJob | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const res = await fetch(`${apiBase()}/jobs/${id}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: PublicJob }).data;
});
