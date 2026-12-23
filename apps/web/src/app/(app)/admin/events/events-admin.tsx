'use client';

import { Icon } from '@/components/icon';
import { ApiError, api } from '@/lib/api-client';
import {
  type EventCard,
  eventStatusLabel,
  eventStatusTone,
  eventWhen,
  feeLabel,
} from '@/lib/events';
import { useApi } from '@/lib/use-api';
import { EVENT_TYPE_ICON, PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Input, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { useCan } from '../admin-shell';

interface AdminEvent extends EventCard {
  typeLabel: string;
  statusReason: string | null;
  paidAt: string | null;
  submittedAt: string | null;
  createdAt: string;
  notInterestedCount: number;
  organizer: {
    userId: string;
    name: string;
    email: string | null;
    phone: string | null;
    verified: boolean;
    organization: { id: string; name: string; verified: boolean } | null;
  };
}

interface AdminEventPage {
  data: AdminEvent[];
  total: number;
  page: number;
  pageSize: number;
  counts: Record<string, number>;
}

interface Organizer {
  userId: string;
  status: 'verified' | 'revoked';
  note: string | null;
  decidedAt: string;
  name: string;
  email: string | null;
  phone: string | null;
  events: number;
}

const TABS = [
  { key: 'pending_review', label: 'To review' },
  { key: 'published', label: 'Live' },
  { key: 'awaiting_payment', label: 'Waiting for fee' },
  { key: 'draft', label: 'Drafts' },
  { key: 'ended', label: 'Ended' },
  { key: 'rejected', label: 'Declined' },
  { key: 'cancelled', label: 'Cancelled' },
  { key: 'removed', label: 'Removed' },
  { key: 'organizers', label: 'Verified organizers' },
] as const;

type Action = 'approve' | 'reject' | 'remove' | 'restore';

/** Admins run events from start to end: review, verify organizers, remove and restore. */
export function EventsAdmin() {
  const params = useSearchParams();
  const router = useRouter();
  const can = useCan();
  const wanted = params.get('tab');
  const tab = TABS.some((t) => t.key === wanted) ? wanted! : 'pending_review';
  const [q, setQ] = useState('');
  const [page, setPage] = useState<AdminEventPage | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [trust, setTrust] = useState<Record<string, boolean>>({});
  const organizers = useApi<Organizer[]>(tab === 'organizers' ? '/admin/events/organizers' : null);
  const moderate = can(P.LISTINGS_MODERATE);

  const load = useCallback(() => {
    if (tab === 'organizers') return;
    const qs = new URLSearchParams({ status: tab });
    if (q.trim()) qs.set('q', q.trim());
    api<AdminEventPage>(`/admin/events?${qs}`).then(
      (res) => setPage(res),
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not load events.'),
    );
  }, [tab, q]);
  useEffect(() => {
    const t = setTimeout(load, 200);
    return () => clearTimeout(t);
  }, [load]);

  const decide = async (e: AdminEvent, action: Action) => {
    setBusy(e.id);
    setError(null);
    setMessage(null);
    try {
      await api(`/admin/events/${e.id}/decision`, {
        body: {
          action,
          reason: reasons[e.id] ?? '',
          verifyOrganizer: action === 'approve' && Boolean(trust[e.id]),
        },
      });
      setMessage(
        {
          approve: `${e.title} is live.`,
          reject: `${e.title} was declined. The organizer was told why.`,
          remove: `${e.title} was removed.`,
          restore: `${e.title} was restored.`,
        }[action],
      );
      load();
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Could not save.');
    } finally {
      setBusy(null);
    }
  };

  const decideOrganizer = async (userId: string, action: 'verify' | 'revoke') => {
    setBusy(userId);
    try {
      await api(`/admin/events/organizers/${userId}`, { body: { action } });
      organizers.reload();
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Could not save.');
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Events</h1>
        <p className="text-sm text-muted-foreground">
          Review events from new organizers, verify organizers you trust, and remove or restore any
          event. Open an event to see its participants and export them.
        </p>
      </div>
      <div role="tablist" className="-mx-1 flex gap-1 overflow-x-auto px-1 pb-1">
        {TABS.map((t) => {
          const n = t.key === 'organizers' ? undefined : page?.counts[t.key];
          return (
            <button
              key={t.key}
              role="tab"
              aria-selected={tab === t.key}
              onClick={() => {
                setPage(null);
                router.replace(`/admin/events?tab=${t.key}` as Route);
              }}
              className={cn(
                'rounded-full px-3 py-1.5 text-sm font-medium whitespace-nowrap',
                tab === t.key
                  ? 'bg-primary text-primary-foreground'
                  : 'bg-muted text-muted-foreground',
              )}
            >
              {t.label}
              {n ? <span className="ml-1.5 opacity-80">{n}</span> : null}
            </button>
          );
        })}
      </div>
      {message ? <Alert tone="success">{message}</Alert> : null}
      {error ? <Alert tone="danger">{error}</Alert> : null}

      {tab === 'organizers' ? (
        <Card
          title="Verified organizers"
          description="Their events go live without waiting for review. Verify someone when you approve one of their events, or revoke it here."
        >
          {!organizers.data ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : organizers.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">No verified organizers yet.</p>
          ) : (
            <ul className="divide-y divide-border">
              {organizers.data.map((o) => (
                <li key={o.userId} className="flex flex-wrap items-center gap-3 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">
                      {o.name}{' '}
                      <Badge tone={o.status === 'verified' ? 'success' : 'neutral'}>
                        {o.status === 'verified' ? 'Verified' : 'Revoked'}
                      </Badge>
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {[o.email, o.phone].filter(Boolean).join(' · ')} · {o.events} events
                      {o.note ? ` · ${o.note}` : ''}
                    </p>
                  </div>
                  {moderate ? (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={busy === o.userId}
                      onClick={() =>
                        void decideOrganizer(
                          o.userId,
                          o.status === 'verified' ? 'revoke' : 'verify',
                        )
                      }
                    >
                      {o.status === 'verified' ? 'Revoke' : 'Verify again'}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      ) : (
        <>
          <label htmlFor="ev-admin-q" className="sr-only">
            Search events
          </label>
          <Input
            id="ev-admin-q"
            placeholder="Search topic, venue, area or organizer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            className="max-w-md"
          />
          {!page ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : page.data.length === 0 ? (
            <Card>
              <p className="text-sm text-muted-foreground">Nothing here.</p>
            </Card>
          ) : (
            <ul className="space-y-3">
              {page.data.map((e) => (
                <li key={e.id}>
                  <Card>
                    <div className="flex flex-wrap gap-4">
                      <div className="flex size-20 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-primary-soft text-3xl">
                        {e.posterUrl ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={e.posterUrl} alt="" className="size-full object-cover" />
                        ) : (
                          <Icon name={EVENT_TYPE_ICON[e.type]} />
                        )}
                      </div>
                      <div className="min-w-0 flex-1 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <Badge tone={eventStatusTone(e)}>{eventStatusLabel(e)}</Badge>
                          <span className="text-xs text-muted-foreground">{e.typeLabel}</span>
                          {e.paidAt ? <Badge tone="success">Fee paid</Badge> : null}
                        </div>
                        <Link
                          href={`/my-events/${e.id}` as Route}
                          className="block font-semibold hover:text-primary"
                        >
                          {e.title}
                        </Link>
                        <p className="text-sm text-muted-foreground">
                          {eventWhen(e)} · {e.venueName}, {e.areaLabel} · {feeLabel(e)}
                        </p>
                        <p className="text-sm">
                          By <strong>{e.organizer.name}</strong>
                          {e.organizer.verified ? (
                            <span className="ml-1 text-xs text-success">✓ verified organizer</span>
                          ) : (
                            <span className="ml-1 text-xs text-warning">not verified</span>
                          )}
                          {e.organizer.organization ? (
                            <>
                              {' '}
                              for {e.organizer.organization.name}
                              {e.organizer.organization.verified ? ' (verified business)' : ''}
                            </>
                          ) : null}
                          <span className="block text-xs text-muted-foreground">
                            {[e.organizer.email, e.organizer.phone].filter(Boolean).join(' · ')}
                          </span>
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {e.goingCount} joining · {e.interestedCount} interested ·{' '}
                          {e.notInterestedCount} not interested
                        </p>
                        {e.statusReason ? (
                          <p className="text-xs text-danger">Reason: {e.statusReason}</p>
                        ) : null}
                      </div>
                    </div>
                    {moderate ? (
                      <div className="mt-4 space-y-2 border-t border-border pt-3">
                        {e.status !== 'removed' ? (
                          <Input
                            aria-label={`Reason for ${e.title}`}
                            placeholder="Reason, sent to the organizer (needed to decline or remove)"
                            value={reasons[e.id] ?? ''}
                            onChange={(x) => setReasons((r) => ({ ...r, [e.id]: x.target.value }))}
                          />
                        ) : null}
                        <div className="flex flex-wrap items-center gap-2">
                          {['pending_review', 'rejected'].includes(e.status) ? (
                            <>
                              <Button
                                size="sm"
                                disabled={busy === e.id}
                                onClick={() => void decide(e, 'approve')}
                              >
                                Approve
                              </Button>
                              {!e.organizer.verified ? (
                                <label className="flex items-center gap-1.5 text-xs">
                                  <input
                                    type="checkbox"
                                    className="size-4 accent-primary"
                                    checked={Boolean(trust[e.id])}
                                    onChange={(x) =>
                                      setTrust((t) => ({ ...t, [e.id]: x.target.checked }))
                                    }
                                  />
                                  Also verify this organizer
                                </label>
                              ) : null}
                            </>
                          ) : null}
                          {['pending_review', 'published'].includes(e.status) ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === e.id}
                              onClick={() => void decide(e, 'reject')}
                            >
                              Decline
                            </Button>
                          ) : null}
                          {e.status === 'removed' ? (
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={busy === e.id}
                              onClick={() => void decide(e, 'restore')}
                            >
                              Restore
                            </Button>
                          ) : (
                            <Button
                              size="sm"
                              variant="ghost"
                              className="text-danger"
                              disabled={busy === e.id}
                              onClick={() => void decide(e, 'remove')}
                            >
                              Remove
                            </Button>
                          )}
                          <Link
                            href={`/my-events/${e.id}` as Route}
                            className="ml-auto text-sm text-primary hover:underline"
                          >
                            Participants and export →
                          </Link>
                        </div>
                      </div>
                    ) : null}
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
