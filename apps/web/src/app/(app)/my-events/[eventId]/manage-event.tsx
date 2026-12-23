'use client';

import { copyText } from '@/lib/clipboard';
import { ApiError, api } from '@/lib/api-client';
import {
  type ManagedEvent,
  type ParticipantList,
  eventStatusLabel,
  eventStatusTone,
  eventWhen,
  feeLabel,
} from '@/lib/events';
import { useApi } from '@/lib/use-api';
import {
  EVENT_RESPONSE_LABELS,
  EVENT_TYPE_EMOJI,
  type EventResponse,
  ORDER_STATUS_LABELS,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Input, Textarea, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';

/** What the organizer should do next, by status. */
function NextStep({ e, onChanged }: { e: ManagedEvent; onChanged: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/events/${e.id}/submit`, { method: 'POST' });
      onChanged();
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Could not submit.');
    } finally {
      setBusy(false);
    }
  };
  const box = (
    tone: 'info' | 'warning' | 'success' | 'danger',
    title: string,
    body: React.ReactNode,
  ) => (
    <Alert tone={tone}>
      <p className="font-semibold">{title}</p>
      <div className="mt-1 text-sm">{body}</div>
      {error ? <p className="mt-2 text-sm text-danger">{error}</p> : null}
    </Alert>
  );
  switch (e.status) {
    case 'draft':
      return box(
        'info',
        'This is a draft. Only you can see it.',
        <div className="flex flex-wrap items-center gap-3">
          <span>
            Submit it when it is ready.
            {e.hostingFee.required ? ` Hosting costs ${e.hostingFee.label}.` : ''}
          </span>
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            Submit event
          </Button>
        </div>,
      );
    case 'awaiting_payment':
      return box(
        'warning',
        `Pay the ${e.hostingFee.label} hosting fee to continue`,
        <div className="flex flex-wrap items-center gap-3">
          <span>
            {e.hostingFee.required
              ? 'Once paid, your event goes to review (or straight live for verified organizers).'
              : 'The fee is no longer needed. Submit again to continue.'}
          </span>
          {e.hostingFee.required && e.isHost ? (
            <Link
              href={`/my-events/${e.id}/pay` as Route}
              className={buttonVariants({ size: 'sm' })}
            >
              Pay {e.hostingFee.label}
            </Link>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => void submit()}>
              Submit event
            </Button>
          )}
        </div>,
      );
    case 'pending_review':
      return box(
        'warning',
        'Waiting for NearFeeds to review it',
        'We check events from new organizers before they go live, usually within a working day. We will notify you.',
      );
    case 'rejected':
      return box(
        'danger',
        'Not approved yet',
        <div className="space-y-2">
          <p>{e.statusReason ?? 'Change the event and submit it again.'}</p>
          <Button size="sm" disabled={busy} onClick={() => void submit()}>
            Submit again
          </Button>
        </div>,
      );
    case 'cancelled':
      return box('danger', 'Cancelled', e.statusReason ?? 'This event is cancelled.');
    case 'removed':
      return box(
        'danger',
        'Removed by NearFeeds',
        e.statusReason ?? 'Contact support for details.',
      );
    default:
      return e.ended
        ? box('info', 'This event has ended', 'Your participant list and export stay here.')
        : box(
            'success',
            'Live on NearFeeds',
            'People near the venue can find it, say they are joining and fill in your form.',
          );
  }
}

/** The organizer's page: status, next step, controls and the participant list. */
export function ManageEvent({ id }: { id: string }) {
  const router = useRouter();
  const event = useApi<ManagedEvent>(`/events/${id}/manage`);
  const [filter, setFilter] = useState<EventResponse | 'all'>('all');
  const [q, setQ] = useState('');
  const params = new URLSearchParams();
  if (filter !== 'all') params.set('response', filter);
  if (q.trim().length >= 2) params.set('q', q.trim());
  const [people, setPeople] = useState<ParticipantList | null>(null);
  const [cancelOpen, setCancelOpen] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const key = `/events/${id}/participants?${params}`;
  const status = event.data?.status;
  useEffect(() => {
    if (!status || status === 'draft') return;
    let stop = false;
    const timer = setTimeout(() => {
      api<ParticipantList>(key).then(
        (res) => !stop && setPeople(res),
        () => undefined,
      );
    }, 200);
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [key, status]);
  const reloadPeople = () => api<ParticipantList>(key).then(setPeople, () => undefined);

  if (event.error) return <Alert tone="danger">{event.error.message}</Alert>;
  if (!event.data) return <p className="text-sm text-muted-foreground">Loading...</p>;
  const e = event.data;
  const live = e.status === 'published' && !e.ended;

  const act = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await fn();
      event.reload();
    } catch (x) {
      setError(x instanceof ApiError ? x.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  };

  const exportExcel = async () => {
    setError(null);
    const res = await fetch(
      `/api/v1/events/${id}/participants/export${filter !== 'all' ? `?response=${filter}` : ''}`,
      { credentials: 'same-origin' },
    ).catch(() => null);
    if (!res?.ok) {
      setError('The export did not download. Try again.');
      return;
    }
    const name =
      /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
      'participants.xlsx';
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <Link
        href={'/my-events' as Route}
        className="text-sm text-muted-foreground hover:text-primary"
      >
        ← My events
      </Link>
      <header className="nf-hero relative overflow-hidden rounded-3xl p-6 shadow-xl shadow-primary/15 sm:p-8">
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <div className="relative flex flex-wrap items-start gap-5">
          <div className="flex size-24 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-white/10 text-4xl ring-4 ring-white/15">
            {e.posterUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={e.posterUrl} alt="" className="size-full object-cover" />
            ) : (
              <span aria-hidden>{EVENT_TYPE_EMOJI[e.type]}</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <Badge tone={eventStatusTone(e)}>{eventStatusLabel(e)}</Badge>
            <h1 className="mt-2 text-2xl font-bold tracking-tight text-balance">{e.title}</h1>
            <p className="mt-1 text-sm text-white/75">
              {eventWhen(e)} · {e.venueName}, {e.areaLabel} · {feeLabel(e)}
            </p>
          </div>
        </div>
        <div className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          {[
            ['Joining', e.goingCount],
            ['Interested', e.interestedCount],
            ['Not interested', e.notInterestedCount],
            ['Checked in', people?.counts.checkedIn ?? 0],
          ].map(([label, n]) => (
            <div key={label} className="rounded-2xl bg-white/10 p-3 backdrop-blur">
              <p className="text-2xl font-bold">{n}</p>
              <p className="text-xs text-white/70">{label}</p>
            </div>
          ))}
        </div>
      </header>

      <NextStep e={e} onChanged={event.reload} />
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Card title="Event controls">
        <div className="flex flex-wrap gap-2">
          {e.status === 'published' || e.status === 'cancelled' ? (
            <Link
              href={`/events/${e.id}` as Route}
              className={buttonVariants({ variant: 'outline' })}
            >
              View public page
            </Link>
          ) : null}
          {!['cancelled', 'removed'].includes(e.status) && !e.ended ? (
            <Link
              href={`/my-events/${e.id}/edit` as Route}
              className={buttonVariants({ variant: 'outline' })}
            >
              Edit event
            </Link>
          ) : null}
          {live ? (
            <>
              <Button
                variant="outline"
                onClick={() => {
                  const url = `${window.location.origin}/events/${e.id}`;
                  void copyText(url).then((ok) =>
                    ok ? setCopied(true) : window.prompt('Copy this link', url),
                  );
                }}
              >
                {copied ? 'Link copied' : 'Copy link to share'}
              </Button>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() =>
                  void act(() =>
                    api(`/events/${e.id}/registration`, {
                      method: 'PATCH',
                      body: { open: !e.registrationOpen },
                    }),
                  )
                }
              >
                {e.registrationOpen ? 'Close sign-ups' : 'Reopen sign-ups'}
              </Button>
            </>
          ) : null}
          {!['cancelled', 'removed'].includes(e.status) && !e.ended ? (
            ['draft', 'rejected', 'awaiting_payment'].includes(e.status) && !e.paidAt ? (
              <Button
                variant="ghost"
                disabled={busy}
                onClick={() =>
                  void act(async () => {
                    await api(`/events/${e.id}`, { method: 'DELETE' });
                    router.push('/my-events' as Route);
                  })
                }
              >
                Delete
              </Button>
            ) : (
              <Button variant="ghost" className="text-danger" onClick={() => setCancelOpen(true)}>
                Cancel event
              </Button>
            )
          ) : null}
        </div>
        {cancelOpen ? (
          <div className="mt-4 space-y-2 rounded-xl border border-danger/30 bg-danger-soft/40 p-4">
            <label htmlFor="cancel-reason" className="text-sm font-medium">
              Tell people why. Everyone who signed up gets a notice and an email.
            </label>
            <Textarea
              id="cancel-reason"
              rows={2}
              value={reason}
              onChange={(x) => setReason(x.target.value)}
            />
            <div className="flex gap-2">
              <Button
                disabled={busy || reason.trim().length < 5}
                onClick={() =>
                  void act(async () => {
                    await api(`/events/${e.id}/cancel`, { body: { reason } });
                    setCancelOpen(false);
                  })
                }
              >
                Cancel the event
              </Button>
              <Button variant="ghost" onClick={() => setCancelOpen(false)}>
                Keep it
              </Button>
            </div>
          </div>
        ) : null}
        {e.orders.length ? (
          <div className="mt-4 text-sm text-muted-foreground">
            <p className="font-medium text-foreground">Hosting fee</p>
            <ul className="mt-1 space-y-0.5">
              {e.orders.map((o) => (
                <li key={o.id}>
                  {o.number} · {ORDER_STATUS_LABELS[o.status]} ·{' '}
                  {new Date(o.createdAt).toLocaleDateString('en-GB')}
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </Card>

      {e.status !== 'draft' ? (
        <Card
          title="Participants"
          description="Everyone who said Joining or Interested, with the details they gave you."
          actions={
            <Button onClick={() => void exportExcel()} disabled={!people?.data.length}>
              ⬇ Export to Excel
            </Button>
          }
        >
          <div className="mb-4 flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Show" className="flex rounded-full bg-muted p-1 text-sm">
              {(['all', 'going', 'interested'] as const).map((f) => (
                <button
                  key={f}
                  type="button"
                  aria-pressed={filter === f}
                  onClick={() => setFilter(f)}
                  className={cn(
                    'rounded-full px-3 py-1 font-medium',
                    filter === f ? 'bg-surface shadow-sm' : 'text-muted-foreground',
                  )}
                >
                  {f === 'all' ? 'Everyone' : EVENT_RESPONSE_LABELS[f]}
                </button>
              ))}
            </div>
            <label htmlFor="p-search" className="sr-only">
              Search participants
            </label>
            <Input
              id="p-search"
              className="ml-auto w-56"
              placeholder="Search name, phone, email"
              value={q}
              onChange={(x) => setQ(x.target.value)}
            />
          </div>
          {!people ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : people.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Nobody yet. Share the link to your event to get sign-ups.
            </p>
          ) : (
            <div className="-mx-5 overflow-x-auto sm:-mx-6">
              <table className="w-full min-w-[40rem] text-left text-sm">
                <thead className="border-b border-border text-xs text-muted-foreground uppercase">
                  <tr>
                    <th className="px-5 py-2 font-medium sm:px-6">Name</th>
                    <th className="px-3 py-2 font-medium">Answer</th>
                    <th className="px-3 py-2 font-medium">Contact</th>
                    {people.formFields.map((f) => (
                      <th key={f.key} className="px-3 py-2 font-medium">
                        {f.label}
                      </th>
                    ))}
                    <th className="px-3 py-2 font-medium">Checked in</th>
                  </tr>
                </thead>
                <tbody>
                  {people.data.map((p) => (
                    <tr key={p.id} className="border-b border-border/60 last:border-0">
                      <td className="px-5 py-2.5 sm:px-6">
                        <p className="font-medium">{p.fullName}</p>
                        <p className="text-xs text-muted-foreground">
                          {new Date(p.createdAt).toLocaleDateString('en-GB', {
                            day: 'numeric',
                            month: 'short',
                          })}
                        </p>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge tone={p.response === 'going' ? 'success' : 'info'}>
                          {EVENT_RESPONSE_LABELS[p.response]}
                        </Badge>
                      </td>
                      <td className="px-3 py-2.5">
                        {p.phone ? (
                          <a href={`tel:${p.phone}`} className="block text-primary">
                            {p.phone}
                          </a>
                        ) : null}
                        {p.email ? (
                          <a
                            href={`mailto:${p.email}`}
                            className="block text-xs text-muted-foreground"
                          >
                            {p.email}
                          </a>
                        ) : null}
                      </td>
                      {people.formFields.map((f) => {
                        const v = p.answers[f.key];
                        return (
                          <td key={f.key} className="px-3 py-2.5">
                            {v === true
                              ? 'Yes'
                              : v === false
                                ? 'No'
                                : v === undefined
                                  ? ''
                                  : String(v)}
                          </td>
                        );
                      })}
                      <td className="px-3 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`${p.fullName} checked in`}
                          className="size-4 accent-primary"
                          checked={Boolean(p.checkedInAt)}
                          onChange={(x) =>
                            void api(`/events/${id}/participants/${p.id}`, {
                              method: 'PATCH',
                              body: { attended: x.target.checked },
                            }).then(reloadPeople)
                          }
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}
    </div>
  );
}
