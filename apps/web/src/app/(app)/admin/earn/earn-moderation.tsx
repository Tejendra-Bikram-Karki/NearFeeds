'use client';

import { REEL_REPORT_LABELS, type ReelReportReason } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, cn } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import type { Ad } from '../../earn/ad-types';

interface ReportedReel {
  id: string;
  caption: string | null;
  status: string;
  createdAt: string;
  author: { id: string; name: string };
  videoUrl: string;
  reports: { id: string; reason: string; details: string | null; createdAt: string }[];
}

const STATUSES = ['pending', 'active', 'paused', 'rejected', 'ended'] as const;

/** Approve sponsored reels before they run, and act on reported reels. */
export function EarnModeration() {
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('pending');
  const ads = useApi<Ad[]>(`/admin/earn/ads?status=${status}`);
  const reports = useApi<ReportedReel[]>('/admin/earn/reports');
  const [error, setError] = useState<string | null>(null);

  const act = async (path: string, body: object, reload: () => void) => {
    setError(null);
    try {
      await api(path, { body });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the decision.');
    }
  };

  return (
    <div className="space-y-6">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Card
        title="Sponsored reels"
        description="Ads run only after approval. Check the video, caption and link."
      >
        <div className="mb-4 flex flex-wrap gap-1.5" role="tablist" aria-label="Ad status">
          {STATUSES.map((s) => (
            <button
              key={s}
              type="button"
              role="tab"
              aria-selected={status === s}
              onClick={() => setStatus(s)}
              className={cn(
                'rounded-full px-3 py-1 text-sm capitalize',
                status === s ? 'bg-primary text-white' : 'bg-muted hover:bg-border',
              )}
            >
              {s}
            </button>
          ))}
        </div>
        {ads.error ? <Alert tone="danger">{ads.error.message}</Alert> : null}
        {ads.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing here.</p>
        ) : null}
        <ul className="grid gap-4 md:grid-cols-2">
          {ads.data?.map((ad) => (
            <li key={ad.id} className="flex gap-4 rounded-2xl border border-border p-3">
              <video
                src={ad.reel.videoUrl}
                className="aspect-[9/16] w-28 shrink-0 rounded-xl bg-black object-cover"
                controls
                muted
                preload="metadata"
              />
              <div className="min-w-0 flex-1 space-y-1.5 text-sm">
                <p className="font-semibold">{ad.organization?.name}</p>
                <p className="line-clamp-3">{ad.reel.caption ?? 'No caption'}</p>
                {ad.linkUrl ? (
                  <p className="truncate text-xs">
                    Link:{' '}
                    <a
                      href={ad.linkUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="underline"
                    >
                      {ad.linkUrl}
                    </a>
                  </p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  {ad.rewardPoints} pts × {ad.maxViews.toLocaleString()} views ·{' '}
                  {ad.paidViews.toLocaleString()} paid
                </p>
                {ad.status === 'pending' ? (
                  <div className="flex gap-2 pt-1">
                    <Button
                      size="sm"
                      onClick={() =>
                        void act(
                          `/admin/earn/ads/${ad.id}/decision`,
                          { decision: 'approve' },
                          ads.reload,
                        )
                      }
                    >
                      Approve
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const note = window.prompt('Why is this ad not approved?') ?? undefined;
                        void act(
                          `/admin/earn/ads/${ad.id}/decision`,
                          { decision: 'reject', note },
                          ads.reload,
                        );
                      }}
                    >
                      Reject
                    </Button>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card title="Reported reels" description="Three open reports hide a reel until you decide.">
        {reports.error ? <Alert tone="danger">{reports.error.message}</Alert> : null}
        {reports.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">No open reports.</p>
        ) : null}
        <ul className="space-y-4">
          {reports.data?.map((r) => (
            <li key={r.id} className="flex gap-4 rounded-2xl border border-border p-3">
              <video
                src={r.videoUrl}
                className="aspect-[9/16] w-28 shrink-0 rounded-xl bg-black object-cover"
                controls
                muted
                preload="metadata"
              />
              <div className="min-w-0 flex-1 space-y-2 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-semibold">{r.author.name}</span>
                  <Badge tone={r.status === 'hidden' ? 'warning' : 'neutral'}>{r.status}</Badge>
                  <span className="text-xs text-muted-foreground">
                    {r.reports.length} open report{r.reports.length === 1 ? '' : 's'}
                  </span>
                </div>
                <p className="line-clamp-2">{r.caption ?? 'No caption'}</p>
                <ul className="space-y-1 text-xs text-muted-foreground">
                  {r.reports.map((x) => (
                    <li key={x.id}>
                      {REEL_REPORT_LABELS[x.reason as ReelReportReason] ?? x.reason}
                      {x.details ? `: ${x.details}` : ''}
                    </li>
                  ))}
                </ul>
                <div className="flex flex-wrap gap-2">
                  <Button
                    size="sm"
                    variant="outline"
                    className="border-danger text-danger hover:bg-danger-soft"
                    onClick={() =>
                      void act(
                        `/admin/earn/reels/${r.id}/decision`,
                        { decision: 'remove' },
                        reports.reload,
                      )
                    }
                  >
                    Remove reel
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void act(
                        `/admin/earn/reels/${r.id}/decision`,
                        { decision: 'dismiss' },
                        reports.reload,
                      )
                    }
                  >
                    Keep it up
                  </Button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
