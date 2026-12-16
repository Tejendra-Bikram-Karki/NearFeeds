import { serverData } from '@/lib/server-api';
import { cache } from 'react';
import type { PublicJob } from '@/lib/types';

/** One public job, shared by the page, its metadata and its share image. */
export const loadPublicJob = cache(async (id: string): Promise<PublicJob | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  return serverData<PublicJob>(`/jobs/${id}`, { revalidate: 0 });
});
