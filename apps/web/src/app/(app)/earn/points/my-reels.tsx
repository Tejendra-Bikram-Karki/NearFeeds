'use client';

import { Icon } from '@/components/icon';
import { compactCount } from '@nearfeeds/constants';
import { Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useApi } from '@/lib/use-api';
import type { Reel } from '../types';

function Grid({ reels, empty }: { reels: Reel[]; empty: string }) {
  if (!reels.length) return <p className="text-sm text-muted-foreground">{empty}</p>;
  return (
    <ul className="grid grid-cols-3 gap-2">
      {reels.map((r) => (
        <li key={r.id}>
          <Link
            href={`/earn/r/${r.id}` as Route}
            className="relative block aspect-[9/16] overflow-hidden rounded-xl bg-black"
            aria-label={r.caption ?? 'Reel'}
          >
            <video
              src={r.videoUrl}
              className="h-full w-full object-cover"
              muted
              preload="metadata"
            />
            <span className="absolute bottom-1 left-1.5 text-xs font-semibold text-white drop-shadow">
              <Icon name="play" /> {compactCount(r.counts.views)}
            </span>
            {r.status === 'hidden' ? (
              <span className="absolute top-1 left-1 rounded bg-amber-400 px-1.5 text-[10px] font-semibold text-black">
                Under review
              </span>
            ) : null}
          </Link>
        </li>
      ))}
    </ul>
  );
}

/** The member's own reels and what they reposted. */
export function MyReels() {
  const { data } = useApi<{ reels: Reel[]; reposts: Reel[] }>('/earn/me');
  if (!data) return null;
  return (
    <>
      <Card title="My reels">
        <Grid reels={data.reels} empty="You have not posted a reel yet." />
      </Card>
      <Card title="Reposts">
        <Grid reels={data.reposts} empty="Reels you repost show up here." />
      </Card>
    </>
  );
}
