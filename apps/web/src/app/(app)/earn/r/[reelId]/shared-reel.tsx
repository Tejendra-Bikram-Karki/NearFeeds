'use client';

import { Alert, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import { ReelFeed } from '../../reel-feed';
import type { Reel } from '../../types';

/** A reel someone shared: plays it, then invites the member to keep watching. */
export function SharedReel({ reelId }: { reelId: string }) {
  const { data, error } = useApi<Reel>(`/earn/reels/${reelId}`);
  if (error) {
    return (
      <Alert tone="danger">
        {error.status === 404 ? 'This reel is no longer available.' : error.message}
      </Alert>
    );
  }
  if (!data) return <p className="text-sm text-muted-foreground">Loading…</p>;
  return (
    <div className="space-y-4">
      <ReelFeed initial={[data]} single />
      <div className="text-center">
        <Link href={'/earn' as Route} className={buttonVariants()}>
          Watch more reels
        </Link>
      </div>
    </div>
  );
}
