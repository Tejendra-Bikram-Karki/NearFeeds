'use client';

import { WALK_LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, cn, Input } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { timeAgo } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface ReportGroup {
  walker: {
    id: string;
    fullName: string;
    email: string | null;
    status: string;
    walkProfile: {
      id: string;
      status: 'active' | 'paused' | 'suspended';
      statusReason: string | null;
      bio: string | null;
      areaLabel: string;
    } | null;
  };
  reports: {
    id: string;
    reason: string;
    details: string | null;
    createdAt: string;
    reviewedAt: string | null;
    reporter: { id: string; fullName: string };
  }[];
}

const STATUSES = [
  { key: 'open', label: 'Open' },
  { key: 'actioned', label: 'Suspended' },
  { key: 'dismissed', label: 'Dismissed' },
] as const;

/** Moderators review Walk Together reports: dismiss, suspend or restore a walker. */
export function WalkReports() {
  const params = useSearchParams();
  const router = useRouter();
  const wanted = params.get('status');
  const status = STATUSES.some((s) => s.key === wanted) ? wanted! : 'open';
  const list = useApi<ReportGroup[]>(`/admin/walk/reports?status=${status}`);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const decide = async (userId: string, action: 'dismiss' | 'suspend' | 'restore') => {
    setBusy(userId);
    setMessage(null);
    try {
      await api(`/admin/walk/walkers/${userId}/decision`, {
        body: { action, reason: reasons[userId] ?? '' },
      });
      setMessage({
        tone: 'success',
        text:
          action === 'suspend'
            ? 'Walker suspended and hidden.'
            : action === 'restore'
              ? 'Walker restored.'
              : 'Reports dismissed.',
      });
      list.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h2 className="text-lg font-semibold">Walk Together reports</h2>
        <p className="text-sm text-muted-foreground">
          Walkers reported by others, most reported first. Walkers reported as under 18, or by three
          people, are paused automatically until you decide.
        </p>
      </div>
      <nav aria-label="Report status" className="flex gap-2 text-sm">
        {STATUSES.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => router.replace(`/admin/walk?status=${s.key}` as Route)}
            aria-current={status === s.key ? 'page' : undefined}
            className={cn(
              'rounded-full border px-3 py-1.5',
              status === s.key
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border text-muted-foreground hover:text-foreground',
            )}
          >
            {s.label}
          </button>
        ))}
      </nav>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {list.data && !list.data.length ? (
        <p className="text-sm text-muted-foreground">Nothing here.</p>
      ) : null}
      {list.data?.map((g) => {
        const p = g.walker.walkProfile;
        return (
          <Card key={g.walker.id}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p className="font-semibold">
                  <Link href={`/admin/users/${g.walker.id}` as Route} className="hover:underline">
                    {g.walker.fullName}
                  </Link>{' '}
                  <span className="font-normal text-muted-foreground">{g.walker.email}</span>
                </p>
                <p className="text-sm text-muted-foreground">
                  {p ? `📍 ${p.areaLabel}` : 'Left Walk Together'} · {g.reports.length} report
                  {g.reports.length === 1 ? '' : 's'}
                </p>
                {p?.bio ? <p className="mt-1 text-sm">“{p.bio}”</p> : null}
              </div>
              {p ? (
                <Badge
                  tone={
                    p.status === 'suspended'
                      ? 'danger'
                      : p.status === 'paused'
                        ? 'warning'
                        : 'success'
                  }
                >
                  {p.status}
                </Badge>
              ) : null}
            </div>
            <ul className="mt-3 space-y-2 text-sm">
              {g.reports.map((r) => (
                <li key={r.id} className="rounded-xl bg-muted/60 px-3 py-2">
                  <span className="font-medium">
                    {(WALK_LABELS.reportReason as Record<string, string>)[r.reason] ?? r.reason}
                  </span>{' '}
                  <span className="text-muted-foreground">
                    by {r.reporter.fullName}, {timeAgo(r.createdAt)}
                  </span>
                  {r.details ? <p className="mt-1">{r.details}</p> : null}
                </li>
              ))}
            </ul>
            {p ? (
              <div className="mt-4 flex flex-wrap items-center gap-2">
                <Input
                  aria-label={`Reason for ${g.walker.fullName}`}
                  placeholder="Reason (shown to the walker if suspended)"
                  className="max-w-sm"
                  value={reasons[g.walker.id] ?? ''}
                  onChange={(e) => setReasons((r) => ({ ...r, [g.walker.id]: e.target.value }))}
                />
                {p.status !== 'suspended' ? (
                  <Button
                    size="sm"
                    disabled={busy === g.walker.id}
                    onClick={() => void decide(g.walker.id, 'suspend')}
                  >
                    Suspend
                  </Button>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy === g.walker.id}
                    onClick={() => void decide(g.walker.id, 'restore')}
                  >
                    Restore
                  </Button>
                )}
                {status === 'open' ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busy === g.walker.id}
                    onClick={() => void decide(g.walker.id, 'dismiss')}
                  >
                    Dismiss reports
                  </Button>
                ) : null}
              </div>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}
