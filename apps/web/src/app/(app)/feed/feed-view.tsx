'use client';

import { NEWEST_OLDEST, SortToggle } from '@/components/sort-toggle';
import {
  FEED_DEFAULT_RADIUS_KM,
  FEED_RADIUS_KM,
  POST_KIND_LABELS,
  POST_KINDS,
  type PostKind,
} from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api, type CurrentUser } from '@/lib/api-client';
import { useApi } from '@/lib/use-api';
import { type FeedPost, formatSalary, type JobCard } from '@/lib/types';
import { placeLabel } from '@/lib/geo';
import { AreaPicker, useFeedArea } from './area-picker';
import { Composer } from './composer';
import { KIND_STYLE } from './kind-style';
import { FeedProfileCard, FeedShortcuts } from './feed-sidebar';
import { PostCard } from './post-card';

type Radius = number | 'all';

/** The nearby feed: posts around a chosen area, newest first, with filters and live jobs beside. */
export function FeedView() {
  const me = useApi<CurrentUser>('/me');
  const [area, setArea] = useFeedArea();
  const [radius, setRadius] = useState<Radius>(FEED_DEFAULT_RADIUS_KM);
  const [kind, setKind] = useState<PostKind | null>(null);
  const [order, setOrder] = useState<'newest' | 'oldest'>('newest');
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const sentinel = useRef<HTMLDivElement>(null);

  const query = useCallback(
    (before?: string) => {
      const p = new URLSearchParams();
      if (area) {
        p.set('lat', String(area.lat));
        p.set('lng', String(area.lng));
        if (radius !== 'all') p.set('radiusKm', String(radius));
      }
      if (kind) p.set('kind', kind);
      if (before) p.set('before', before);
      if (order !== 'newest') p.set('order', order);
      return `/feed?${p.toString()}`;
    },
    [area, radius, kind, order],
  );

  // Only the newest request may update the list, so switching area or filter
  // quickly never shows posts from the previous choice.
  const latest = useRef(0);
  const load = useCallback(
    async (before?: string) => {
      const id = ++latest.current;
      setLoading(true);
      setError(null);
      try {
        const res = await api<{ data: FeedPost[]; meta: { nextCursor: string | null } }>(
          query(before),
        );
        if (id !== latest.current) return;
        setPosts((prev) => (before ? [...prev, ...res.data] : res.data));
        setCursor(res.meta.nextCursor);
      } catch (e) {
        if (id !== latest.current) return;
        setError(e instanceof ApiError ? e.message : 'Could not load the feed.');
      } finally {
        if (id === latest.current) setLoading(false);
      }
    },
    [query],
  );

  useEffect(() => {
    if (!area) return;
    queueMicrotask(() => void load());
  }, [area, load]);

  // Load the next page when the end of the list scrolls into view.
  useEffect(() => {
    const el = sentinel.current;
    if (!el || !cursor) return;
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !loading) void load(cursor);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [cursor, loading, load]);

  const radiusLabel = radius === 'all' ? 'Everywhere' : `Within ${radius} km`;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_18rem] xl:-mx-16 xl:grid-cols-[14.5rem_minmax(0,1fr)_18rem]">
      <aside
        aria-label="You"
        className="hidden space-y-4 xl:sticky xl:top-32 xl:block xl:self-start"
      >
        {me.data ? (
          <>
            <FeedProfileCard me={me.data} />
            <FeedShortcuts />
          </>
        ) : null}
      </aside>
      <div className="min-w-0 space-y-4">
        <div className="nf-hero relative overflow-hidden rounded-2xl px-5 py-4 shadow-lg shadow-primary/10">
          <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
          <div className="relative">
            <p className="flex items-center gap-2 text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
              <span aria-hidden className="relative flex size-2">
                <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
                <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
              </span>
              Nearby feed
            </p>
            <h1 className="mt-1 text-xl font-bold tracking-tight sm:text-2xl">
              What&apos;s happening around{' '}
              <span className="nf-gradient-text">{area?.name ?? '…'}</span>
            </h1>
            <p className="mt-0.5 text-sm text-white/75">
              Hiring, people looking for work, questions and local news, from people near you.
            </p>
          </div>
        </div>

        <details className="group rounded-2xl border border-border bg-surface shadow-sm lg:hidden">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm">
            <span className="truncate">
              <span aria-hidden>📍</span> <strong>{area ? area.name : '…'}</strong> ·{' '}
              {radius === 'all' ? 'Everywhere' : `${radius} km`}
            </span>
            <span className="font-medium text-primary">Change</span>
          </summary>
          <div className="space-y-3 border-t border-border px-4 py-3">
            <AreaPicker onPick={setArea} />
            <RadiusChips radius={radius} setRadius={setRadius} />
          </div>
        </details>

        {me.data ? (
          <Composer me={me.data} area={area} onPosted={(p) => setPosts((prev) => [p, ...prev])} />
        ) : null}

        <div
          role="toolbar"
          aria-label="Filter posts"
          className="flex gap-2 overflow-x-auto pb-1 lg:hidden"
        >
          <FilterChips kind={kind} setKind={setKind} />
        </div>

        {error ? (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-danger-soft px-4 py-3 text-sm text-danger"
          >
            <span>{error}</span>
            <button
              type="button"
              onClick={() => void load()}
              className="rounded-md border border-current px-2.5 py-1 font-medium"
            >
              Try again
            </button>
          </div>
        ) : null}

        <div className="flex items-center gap-3">
          <span aria-hidden className="h-px flex-1 bg-border" />
          <p className="text-xs font-medium text-muted-foreground">
            {order === 'newest' ? 'Latest posts first' : 'Oldest posts first'}
          </p>
          <SortToggle value={order} options={NEWEST_OLDEST} onChange={setOrder} label="Order" />
        </div>
        <div className="space-y-4" aria-busy={loading} aria-live="polite">
          {posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              onDeleted={(id) => setPosts((prev) => prev.filter((x) => x.id !== id))}
              onCreated={(p) => {
                setPosts((prev) => [p, ...prev]);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
            />
          ))}
          {loading && !posts.length
            ? [0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-40 animate-pulse rounded-2xl border border-border bg-surface"
                />
              ))
            : null}
          {!loading && !posts.length && !error ? (
            <div className="rounded-2xl border border-dashed border-border bg-surface p-10 text-center">
              <p className="text-3xl" aria-hidden>
                🌱
              </p>
              <p className="mt-2 font-semibold">No posts here yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Be the first to post near {area?.name ?? 'you'}, or widen the distance.
              </p>
              {radius !== 'all' ? (
                <Button
                  variant="outline"
                  size="sm"
                  className="mt-4"
                  onClick={() => setRadius('all')}
                >
                  Show everywhere
                </Button>
              ) : null}
            </div>
          ) : null}
          <div ref={sentinel} />
          {cursor && !loading ? (
            <div className="text-center">
              <Button variant="outline" size="sm" onClick={() => void load(cursor)}>
                Load more
              </Button>
            </div>
          ) : null}
        </div>
      </div>

      <aside className="hidden space-y-4 lg:sticky lg:top-32 lg:block lg:max-h-[calc(100dvh-9rem)] lg:self-start lg:overflow-y-auto lg:pb-4">
        <section className="nf-card p-4">
          <h2 className="text-sm font-semibold">Area</h2>
          <p className="mt-1 text-sm">
            <span aria-hidden>📍</span> <strong>{area ? placeLabel(area) : 'Loading…'}</strong>
          </p>
          <div className="mt-3">
            <AreaPicker onPick={setArea} />
          </div>
          <h2 className="mt-4 text-sm font-semibold">Distance</h2>
          <div className="mt-2">
            <RadiusChips radius={radius} setRadius={setRadius} />
          </div>
          <p className="mt-2 text-xs text-muted-foreground">{radiusLabel}</p>
          <div className="mt-4 hidden lg:block">
            <h2 className="text-sm font-semibold">Show</h2>
            <div className="mt-2 flex flex-col gap-1">
              <FilterChips kind={kind} setKind={setKind} vertical />
            </div>
          </div>
        </section>
        <div className="hidden lg:block">
          <JobsNearby area={area} />
        </div>
        {me.data ? (
          <section className="hidden nf-card p-4 lg:block xl:hidden">
            <div className="flex items-center gap-3">
              <Avatar id={me.data.id} name={me.data.fullName} photoId={me.data.avatarId} />
              <div className="min-w-0">
                <Link
                  href={`/people/${me.data.id}` as Route}
                  className="block truncate font-semibold hover:underline"
                >
                  {me.data.fullName}
                </Link>
                <Link href="/profile" className="text-sm text-primary hover:underline">
                  Improve your profile
                </Link>
              </div>
            </div>
          </section>
        ) : null}
      </aside>
    </div>
  );
}

function RadiusChips({ radius, setRadius }: { radius: Radius; setRadius: (r: Radius) => void }) {
  return (
    <div role="radiogroup" aria-label="Distance" className="flex flex-wrap gap-1.5">
      {[...FEED_RADIUS_KM, 'all' as const].map((r) => (
        <button
          key={r}
          type="button"
          role="radio"
          aria-checked={radius === r}
          onClick={() => setRadius(r)}
          className={cn(
            'rounded-full border px-3 py-1 text-sm',
            radius === r
              ? 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-sm shadow-primary/30'
              : 'border-border hover:border-primary/50 hover:bg-primary/5',
          )}
        >
          {r === 'all' ? 'Everywhere' : `${r} km`}
        </button>
      ))}
    </div>
  );
}

function FilterChips({
  kind,
  setKind,
  vertical,
}: {
  kind: PostKind | null;
  setKind: (k: PostKind | null) => void;
  vertical?: boolean;
}) {
  const options: (PostKind | null)[] = [null, ...POST_KINDS];
  return options.map((k) => {
    const active = kind === k;
    return (
      <button
        key={k ?? 'all'}
        type="button"
        aria-pressed={active}
        onClick={() => setKind(k)}
        className={cn(
          'inline-flex shrink-0 items-center gap-2 text-sm transition-colors',
          vertical ? 'rounded-lg px-2.5 py-2 text-left' : 'rounded-full border px-3 py-1.5',
          active
            ? vertical
              ? 'bg-primary-soft font-medium text-primary'
              : 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-sm shadow-primary/30'
            : vertical
              ? 'text-muted-foreground hover:bg-muted hover:text-foreground'
              : 'border-border bg-surface hover:border-primary',
        )}
      >
        <span aria-hidden>{k ? KIND_STYLE[k].icon : '🗞️'}</span>
        {k ? POST_KIND_LABELS[k] : 'Everything'}
      </button>
    );
  });
}

/** A few live jobs near the feed's area, so the feed and job search feel like one place. */
function JobsNearby({ area }: { area: { name: string; lat: number; lng: number } | null }) {
  const [jobs, setJobs] = useState<JobCard[] | null>(null);
  useEffect(() => {
    if (!area) return;
    api<{ data: JobCard[] }>('/discovery/jobs', {
      body: { origin: { lat: area.lat, lng: area.lng }, radiusKm: 25, sort: 'newest', limit: 4 },
    }).then(
      (res) => setJobs(res.data),
      () => setJobs([]),
    );
  }, [area]);
  return (
    <section className="nf-card p-4">
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Jobs near {area?.name ?? 'you'}</h2>
        <Link href="/jobs" className="text-xs text-primary hover:underline">
          See all
        </Link>
      </div>
      <ul className="mt-3 space-y-3">
        {jobs === null ? <li className="text-sm text-muted-foreground">Loading…</li> : null}
        {jobs?.length === 0 ? (
          <li className="text-sm text-muted-foreground">No open jobs within 25 km yet.</li>
        ) : null}
        {jobs?.map((j) => (
          <li key={j.id}>
            <Link href={`/jobs/${j.id}` as Route} className="group block">
              <p className="truncate text-sm font-medium group-hover:text-primary">{j.title}</p>
              <p className="truncate text-xs text-muted-foreground">
                {j.organization.name}
                {j.distanceKm !== null ? ` · ${j.distanceKm} km` : ''}
              </p>
              {formatSalary(j.salaryMin, j.salaryMax, j.currency) ? (
                <p className="truncate text-xs text-success">
                  {formatSalary(j.salaryMin, j.salaryMax, j.currency)}
                </p>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
