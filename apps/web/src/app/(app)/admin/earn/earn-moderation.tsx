'use client';

import { REEL_REPORT_LABELS, type ReelReportReason } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Input, Textarea, cn } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import type { Ad } from '../../earn/ad-types';
import { STATUS_TONE } from '../admin-ui';

interface ReportedReel {
  id: string;
  caption: string | null;
  status: string;
  createdAt: string;
  author: { id: string; name: string };
  videoUrl: string;
  reports: { id: string; reason: string; details: string | null; createdAt: string }[];
}

const STATUSES = ['pending', 'active', 'paused', 'rejected', 'ended', 'all'] as const;

const AD_ACTIONS: Record<string, { action: string; label: string }[]> = {
  pending: [
    { action: 'approve', label: 'Approve' },
    { action: 'reject', label: 'Reject' },
    { action: 'end', label: 'End' },
  ],
  active: [
    { action: 'pause', label: 'Pause' },
    { action: 'reject', label: 'Take down' },
    { action: 'end', label: 'End now' },
  ],
  paused: [
    { action: 'resume', label: 'Resume' },
    { action: 'reject', label: 'Take down' },
    { action: 'end', label: 'End' },
  ],
  rejected: [{ action: 'approve', label: 'Approve after all' }],
  ended: [],
};

/** Run sponsored reels in every state, and act on reported reels. */
export function EarnModeration() {
  const [status, setStatus] = useState<(typeof STATUSES)[number]>('pending');
  const ads = useApi<Ad[]>(`/admin/earn/ads?status=${status}`);
  const counts = useApi<Record<string, number>>('/admin/earn/ads-counts');
  const reports = useApi<ReportedReel[]>('/admin/earn/reports');
  const [error, setError] = useState<string | null>(null);

  const act = async (path: string, body: object, reload: () => void) => {
    setError(null);
    try {
      await api(path, { body });
      reload();
      counts.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the decision.');
    }
  };

  return (
    <div className="space-y-6">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Card
        title="Sponsored reels"
        description="Ads run only after approval. Pause, take down, end or remove any ad, and change its reward or view budget."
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
              {s !== 'all' && counts.data?.[s] ? ` (${counts.data[s]})` : ''}
            </button>
          ))}
        </div>
        {ads.error ? <Alert tone="danger">{ads.error.message}</Alert> : null}
        {ads.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No {status === 'all' ? '' : `${status} `}ads.
            {status === 'active'
              ? ' Ads appear here once approved and while they have views left.'
              : ''}
          </p>
        ) : null}
        <ul className="grid gap-4 md:grid-cols-2">
          {ads.data?.map((ad) => (
            <AdCard
              key={ad.id}
              ad={ad}
              onAct={(body) => act(`/admin/earn/ads/${ad.id}/action`, body, ads.reload)}
            />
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

function AdCard({ ad, onAct }: { ad: Ad; onAct: (body: object) => Promise<void> }) {
  const [form, setForm] = useState<null | 'note' | 'edit' | 'remove'>(null);
  const [pendingAction, setPendingAction] = useState('');
  const [note, setNote] = useState('');
  const [reward, setReward] = useState(String(ad.rewardPoints));
  const [views, setViews] = useState(String(ad.maxViews));
  const actions = AD_ACTIONS[ad.status] ?? [];

  const start = (action: string) => {
    setNote('');
    if (action === 'reject' || action === 'pause' || action === 'end') {
      setPendingAction(action);
      setForm('note');
    } else {
      void onAct({ action });
    }
  };

  return (
    <li className="flex gap-4 rounded-2xl border border-border p-3">
      <video
        src={ad.reel.videoUrl}
        className="aspect-[9/16] w-28 shrink-0 rounded-xl bg-black object-cover"
        controls
        muted
        preload="metadata"
      />
      <div className="min-w-0 flex-1 space-y-1.5 text-sm">
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-semibold">{ad.organization?.name}</p>
          <Badge tone={STATUS_TONE[ad.status] ?? 'neutral'}>{ad.status}</Badge>
        </div>
        <p className="line-clamp-3">{ad.reel.caption ?? 'No caption'}</p>
        {ad.linkUrl ? (
          <p className="truncate text-xs">
            Link:{' '}
            <a
              href={ad.linkUrl}
              target="_blank"
              rel="noopener noreferrer nofollow"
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
        {form === 'note' ? (
          <div className="space-y-2 pt-1">
            <Textarea
              aria-label="Note to the organization"
              rows={2}
              placeholder={pendingAction === 'reject' ? 'Why (required)' : 'Note (optional)'}
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={pendingAction === 'reject' && note.trim().length < 3}
                onClick={() => {
                  void onAct({ action: pendingAction, note: note.trim() || undefined });
                  setForm(null);
                }}
              >
                Confirm
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : form === 'edit' ? (
          <div className="space-y-2 pt-1">
            <div className="grid grid-cols-2 gap-2">
              <Input
                aria-label="Points per view"
                type="number"
                min={1}
                value={reward}
                onChange={(e) => setReward(e.target.value)}
              />
              <Input
                aria-label="Most views"
                type="number"
                min={ad.paidViews || 1}
                value={views}
                onChange={(e) => setViews(e.target.value)}
              />
            </div>
            <p className="text-xs text-muted-foreground">Points per view · most views</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  void onAct({
                    action: 'update',
                    rewardPoints: Number(reward),
                    maxViews: Number(views),
                  });
                  setForm(null);
                }}
              >
                Save
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : form === 'remove' ? (
          <div className="space-y-2 pt-1">
            <p className="text-danger">Remove this ad and its reel everywhere?</p>
            <div className="flex gap-2">
              <Button
                size="sm"
                onClick={() => {
                  void onAct({ action: 'remove' });
                  setForm(null);
                }}
              >
                Remove
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setForm(null)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="flex flex-wrap gap-2 pt-1">
            {actions.map((a) => (
              <Button
                key={a.action}
                size="sm"
                variant={a.action === 'approve' || a.action === 'resume' ? 'primary' : 'outline'}
                onClick={() => start(a.action)}
              >
                {a.label}
              </Button>
            ))}
            {ad.status !== 'rejected' ? (
              <Button size="sm" variant="outline" onClick={() => setForm('edit')}>
                Change budget
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() => setForm('remove')}
            >
              Remove
            </Button>
          </div>
        )}
      </div>
    </li>
  );
}
