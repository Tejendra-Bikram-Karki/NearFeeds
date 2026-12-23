'use client';

import { Icon } from '@/components/icon';
import { SortToggle } from '@/components/sort-toggle';
import {
  WALK_LABELS,
  WALK_PACES,
  WALK_PURPOSES,
  WALK_REPORT_REASONS,
  WALK_RULES,
  WALK_TIMES,
  type WalkReportReason,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { useApi } from '@/lib/use-api';
import type { Walker, WalkProfile } from './types';

const label = <K extends keyof typeof WALK_LABELS>(group: K, key: string) =>
  (WALK_LABELS[group] as Record<string, string>)[key] ?? key;

/** Walkers near my area, with filters, invite, block and report. */
export function NearbyWalkers({
  profile,
  onChanged,
}: {
  profile: WalkProfile;
  onChanged: () => void;
}) {
  const [radiusKm, setRadiusKm] = useState<number>(WALK_RULES.defaultRadiusKm);
  const [pace, setPace] = useState('');
  const [time, setTime] = useState('');
  const [purpose, setPurpose] = useState('');
  const [sort, setSort] = useState<'newest' | 'nearest'>('newest');
  const q = new URLSearchParams({ radiusKm: String(radiusKm), sort });
  if (pace) q.set('pace', pace);
  if (time) q.set('time', time);
  if (purpose) q.set('purpose', purpose);
  const list = useApi<Walker[]>(`/walk/nearby?${q.toString()}`);

  if (profile.status !== 'active') {
    return (
      <Card title="Walkers near you">
        <p className="text-sm text-muted-foreground">
          {profile.status === 'paused'
            ? 'Resume your walk profile to see and invite walkers.'
            : 'Walker search is off while your profile is suspended.'}
        </p>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      <div className="grid gap-3 rounded-2xl border border-border bg-surface p-4 sm:grid-cols-4">
        <Field id="walk-radius" label="Within">
          <Select
            id="walk-radius"
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
          >
            {WALK_RULES.radiusKmOptions.map((km) => (
              <option key={km} value={km}>
                {km} km of {profile.areaLabel.split(',')[0]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="walk-pace" label="Pace">
          <Select id="walk-pace" value={pace} onChange={(e) => setPace(e.target.value)}>
            <option value="">Any pace</option>
            {WALK_PACES.map((p) => (
              <option key={p} value={p}>
                {WALK_LABELS.pace[p]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="walk-time" label="When">
          <Select id="walk-time" value={time} onChange={(e) => setTime(e.target.value)}>
            <option value="">Any time</option>
            {WALK_TIMES.map((t) => (
              <option key={t} value={t}>
                {WALK_LABELS.time[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="walk-purpose" label="Looking for">
          <Select id="walk-purpose" value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="">Anything</option>
            {WALK_PURPOSES.map((p) => (
              <option key={p} value={p}>
                {WALK_LABELS.purpose[p]}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div className="flex justify-end">
        <SortToggle
          value={sort}
          onChange={setSort}
          label="Order"
          options={[
            { value: 'newest', label: 'Recently active' },
            { value: 'nearest', label: 'Nearest' },
          ]}
        />
      </div>

      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Looking for walkers…</p>
      ) : null}
      {list.data && !list.data.length ? (
        <Card title="No walkers here yet">
          <p className="text-sm text-muted-foreground">
            Try a wider distance or fewer filters. As more neighbours join, they will show up here.
          </p>
        </Card>
      ) : null}
      <ul className="grid gap-3 sm:grid-cols-2">
        {list.data?.map((w) => (
          <li key={w.walkerId}>
            <WalkerCard
              walker={w}
              onChanged={() => {
                list.reload();
                onChanged();
              }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function WalkerCard({ walker: w, onChanged }: { walker: Walker; onChanged: () => void }) {
  const [mode, setMode] = useState<'idle' | 'invite' | 'report'>('idle');
  const [note, setNote] = useState('');
  const [reason, setReason] = useState<WalkReportReason>('unsafe_behaviour');
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const run = async (fn: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await fn();
      setMessage({ tone: 'success', text: done });
      setMode('idle');
      onChanged();
    } catch (e) {
      setMessage({
        tone: 'danger',
        text: e instanceof ApiError ? e.message : 'Something went wrong.',
      });
    } finally {
      setBusy(false);
    }
  };

  const invite = () =>
    run(
      () => api('/walk/invites', { body: { walkerId: w.walkerId, message: note } }),
      `Invite sent. If ${w.firstName} says yes, you can chat in Messages.`,
    );
  const accept = () =>
    run(
      () => api(`/walk/invites/${w.invite.id}`, { body: { action: 'accept' } }),
      'Connected! Say hi in Messages.',
    );
  const block = () => {
    if (!window.confirm(`Block ${w.firstName}? You will no longer see each other here.`)) return;
    void run(() => api('/walk/blocks', { body: { walkerId: w.walkerId } }), 'Blocked.');
  };
  const report = () =>
    run(
      () => api('/walk/reports', { body: { walkerId: w.walkerId, reason, details, block: true } }),
      'Thanks. Our team will review this, and you will not see each other again.',
    );

  return (
    <article className="flex h-full flex-col rounded-2xl border border-border bg-surface p-4 transition hover:border-primary/40">
      <div className="flex items-start gap-3">
        <span
          aria-hidden
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-primary-soft text-lg font-semibold text-primary"
        >
          {w.firstName.slice(0, 1).toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold">
            {w.firstName} <span className="font-normal text-muted-foreground">· {w.ageBand}</span>
          </h3>
          <p className="truncate text-sm text-muted-foreground">
            <Icon name="map-pin" /> {w.areaLabel}
          </p>
          <p className="text-xs font-medium text-primary">{w.distance}</p>
        </div>
      </div>
      {w.bio ? <p className="mt-3 line-clamp-3 text-sm">{w.bio}</p> : null}
      <div className="mt-3 flex flex-wrap gap-1.5">
        {w.paces.map((p) => (
          <Badge key={p}>{label('pace', p)}</Badge>
        ))}
        {w.times.map((t) => (
          <Badge key={t} tone="info">
            {label('time', t)}
          </Badge>
        ))}
        {w.purposes.map((p) => (
          <Badge key={p} tone="success">
            {label('purpose', p)}
          </Badge>
        ))}
      </div>

      {message ? (
        <Alert tone={message.tone} className="mt-3">
          {message.text}
        </Alert>
      ) : null}

      {mode === 'invite' ? (
        <div className="mt-3 space-y-2">
          <Field id={`invite-${w.walkerId}`} label="Add a note (optional)">
            <Textarea
              id={`invite-${w.walkerId}`}
              rows={2}
              maxLength={WALK_RULES.inviteMessageMax}
              placeholder="Morning walk around the park this weekend?"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void invite()} disabled={busy}>
              Send invite
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode('idle')}>
              Cancel
            </Button>
          </div>
        </div>
      ) : mode === 'report' ? (
        <div className="mt-3 space-y-2">
          <Field id={`reason-${w.walkerId}`} label="What happened?">
            <Select
              id={`reason-${w.walkerId}`}
              value={reason}
              onChange={(e) => setReason(e.target.value as WalkReportReason)}
            >
              {WALK_REPORT_REASONS.map((r) => (
                <option key={r} value={r}>
                  {WALK_LABELS.reportReason[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id={`details-${w.walkerId}`} label="Details (optional)">
            <Textarea
              id={`details-${w.walkerId}`}
              rows={2}
              maxLength={1000}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button size="sm" onClick={() => void report()} disabled={busy}>
              Report and block
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode('idle')}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="mt-auto flex flex-wrap items-center gap-2 pt-4">
          {w.invite.state === 'none' ? (
            <Button size="sm" onClick={() => setMode('invite')}>
              Invite to walk
            </Button>
          ) : w.invite.state === 'invited' ? (
            <Badge tone="warning">Invite sent</Badge>
          ) : w.invite.state === 'invited_you' ? (
            <Button size="sm" onClick={() => void accept()} disabled={busy}>
              Accept their invite
            </Button>
          ) : (
            <Link
              href={'/walk?tab=invites' as Route}
              className="text-sm font-medium text-primary hover:underline"
            >
              Connected · open chat
            </Link>
          )}
          <span className="ml-auto flex gap-3 text-xs">
            <button
              type="button"
              className="text-muted-foreground hover:text-foreground"
              onClick={block}
            >
              Block
            </button>
            <button
              type="button"
              className="text-muted-foreground hover:text-danger"
              onClick={() => setMode('report')}
            >
              Report
            </button>
          </span>
        </div>
      )}
    </article>
  );
}
