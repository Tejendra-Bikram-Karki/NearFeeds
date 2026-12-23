'use client';

import { Icon } from '@/components/icon';
import { WALK_LABELS, WALK_SAFETY_TIPS } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { useApi } from '@/lib/use-api';
import { JoinForm } from './join-form';
import { NearbyWalkers } from './nearby-walkers';
import type { WalkInvites, WalkProfile } from './types';
import { WalkInvitesPanel } from './walk-invites';

const TABS = [
  { key: 'nearby', label: 'Walkers near you' },
  { key: 'invites', label: 'Invites' },
  { key: 'profile', label: 'My walk profile' },
] as const;
type Tab = (typeof TABS)[number]['key'];

/** My walk profile: loading, null (not joined) or the profile. */
function useWalkProfile() {
  const [state, setState] = useState<{
    loading: boolean;
    data: WalkProfile | null;
    error: ApiError | null;
  }>({ loading: true, data: null, error: null });
  const [version, setVersion] = useState(0);
  useEffect(() => {
    let live = true;
    api<{ data: WalkProfile | null }>('/walk/me').then(
      (res) => live && setState({ loading: false, data: res.data, error: null }),
      (e: unknown) =>
        live &&
        setState({
          loading: false,
          data: null,
          error: e instanceof ApiError ? e : new ApiError(500, 'INTERNAL_ERROR', 'Failed to load.'),
        }),
    );
    return () => {
      live = false;
    };
  }, [version]);
  const reload = useCallback(() => setVersion((v) => v + 1), []);
  return { ...state, reload };
}

/**
 * Walk Together home: join (18+, approximate area, safety tips), find walkers
 * nearby, answer invites and manage your walk profile.
 */
export function WalkView() {
  const params = useSearchParams();
  const router = useRouter();
  const me = useWalkProfile();
  const invites = useApi<WalkInvites>(me.data ? '/walk/invites' : null);
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const wanted = params.get('tab');
  const tab: Tab = TABS.some((t) => t.key === wanted) ? (wanted as Tab) : 'nearby';
  const go = (t: Tab) => router.replace(`/walk?tab=${t}` as Route, { scroll: false });

  if (me.error?.status === 404) {
    return (
      <Card title="Walk Together is not open yet">
        <p className="text-sm text-muted-foreground">
          This space opens once the NearFeeds team switches it on. Meanwhile, find{' '}
          <Link href="/jobs" className="text-primary hover:underline">
            jobs
          </Link>{' '}
          or{' '}
          <Link href="/explore" className="text-primary hover:underline">
            places
          </Link>{' '}
          near you.
        </p>
      </Card>
    );
  }
  if (me.error) return <Alert tone="danger">{me.error.message}</Alert>;
  if (me.loading) return <p className="text-sm text-muted-foreground">Loading…</p>;

  const header = (
    <header className="relative overflow-hidden rounded-2xl border border-border bg-surface p-6 sm:p-8">
      <p className="text-sm font-medium text-primary">
        <Icon name="footprints" /> Walk Together
      </p>
      <h1 className="mt-2 text-2xl font-bold tracking-tight sm:text-3xl">
        Find people nearby to walk with
      </h1>
      <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
        For adults 18 and over. Others only see your first name, age range and rough area, never
        your exact location. Chat opens only when you both say yes.
      </p>
    </header>
  );

  // Not joined yet, or editing.
  if (!me.data || editing) {
    return (
      <div className="space-y-6">
        {header}
        <JoinForm
          initial={me.data}
          onSaved={(text) => {
            setEditing(false);
            setMessage({ tone: 'success', text });
            me.reload();
          }}
          onCancel={me.data ? () => setEditing(false) : undefined}
        />
      </div>
    );
  }

  const p = me.data;
  const pending = invites.data?.incoming.length ?? 0;

  const setStatus = async (status: 'active' | 'paused') => {
    setMessage(null);
    try {
      await api('/walk/me/status', { method: 'PATCH', body: { status } });
      setMessage({
        tone: 'success',
        text:
          status === 'paused'
            ? 'You are hidden from walkers until you resume.'
            : 'You are visible again.',
      });
      me.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not update.' });
    }
  };

  const leave = async () => {
    if (
      !window.confirm('Leave Walk Together? Your walk profile and open invites will be removed.')
    ) {
      return;
    }
    try {
      await api('/walk/me', { method: 'DELETE' });
      me.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not leave.' });
    }
  };

  return (
    <div className="space-y-6">
      {header}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {p.status === 'suspended' ? (
        <Alert tone="danger">
          Your walk profile is suspended: {p.statusReason ?? 'under review'}. Other walkers cannot
          see you. Contact support if you think this is a mistake.
        </Alert>
      ) : p.status === 'paused' ? (
        <Alert tone="warning">
          Your walk profile is paused, so nobody can see or invite you.{' '}
          <button
            type="button"
            className="font-medium underline"
            onClick={() => void setStatus('active')}
          >
            Resume
          </button>
        </Alert>
      ) : null}

      <nav aria-label="Walk Together" className="flex gap-1 rounded-full bg-muted p-1 text-sm">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => go(t.key)}
            aria-current={tab === t.key ? 'page' : undefined}
            className={cn(
              'flex flex-1 items-center justify-center gap-2 rounded-full px-3 py-2 font-medium transition',
              tab === t.key
                ? 'bg-surface text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {t.label}
            {t.key === 'invites' && pending ? <Badge tone="info">{pending}</Badge> : null}
          </button>
        ))}
      </nav>

      <div className="grid gap-6 lg:grid-cols-[1fr_18rem]">
        <div className="min-w-0">
          {tab === 'nearby' ? (
            <NearbyWalkers profile={p} onChanged={invites.reload} />
          ) : tab === 'invites' ? (
            <WalkInvitesPanel
              invites={invites.data}
              error={invites.error?.message ?? null}
              onChanged={invites.reload}
            />
          ) : (
            <Card title="My walk profile">
              <dl className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <dt className="text-muted-foreground">Area others see</dt>
                  <dd className="font-medium">{p.areaLabel}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Age range shown</dt>
                  <dd className="font-medium">{p.ageBand}</dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">Pace</dt>
                  <dd>
                    {p.paces
                      .map((x) => WALK_LABELS.pace[x as keyof typeof WALK_LABELS.pace])
                      .join(', ')}
                  </dd>
                </div>
                <div>
                  <dt className="text-muted-foreground">When</dt>
                  <dd>
                    {p.times
                      .map((x) => WALK_LABELS.time[x as keyof typeof WALK_LABELS.time])
                      .join(', ')}
                  </dd>
                </div>
                {p.bio ? (
                  <div className="sm:col-span-2">
                    <dt className="text-muted-foreground">About</dt>
                    <dd className="whitespace-pre-line">{p.bio}</dd>
                  </div>
                ) : null}
              </dl>
              <div className="mt-5 flex flex-wrap gap-2">
                {p.status !== 'suspended' ? (
                  <Button variant="outline" onClick={() => setEditing(true)}>
                    Edit
                  </Button>
                ) : null}
                {p.status === 'active' ? (
                  <Button variant="outline" onClick={() => void setStatus('paused')}>
                    Pause (hide me)
                  </Button>
                ) : null}
                {p.status !== 'suspended' ? (
                  <Button variant="ghost" className="text-danger" onClick={() => void leave()}>
                    Leave Walk Together
                  </Button>
                ) : null}
              </div>
            </Card>
          )}
        </div>
        <aside>
          <Card title="Walk safely">
            <ul className="space-y-2 text-sm text-muted-foreground">
              {WALK_SAFETY_TIPS.map((t) => (
                <li key={t} className="flex gap-2">
                  <span aria-hidden className="text-success">
                    ✓
                  </span>
                  {t}
                </li>
              ))}
            </ul>
          </Card>
        </aside>
      </div>
    </div>
  );
}
