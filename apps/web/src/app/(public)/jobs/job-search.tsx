'use client';

import { EMPLOYMENT_TYPES, LABELS, MIN_RADIUS_KM, RADIUS_STOPS_KM } from '@nearfeeds/constants';
import { Alert, Button, cn, Input, Select } from '@nearfeeds/ui';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { JobCardView } from '../../../components/job-card';
import { JobMap, type MapPin } from '../../../components/map/job-map';
import { type Origin, PlacePicker } from '../../../components/place-picker';
import { browserTimeZone, placeLabel, timeZoneCity } from '../../../lib/geo';
import { usePlatformConfig } from '../../../lib/platform';
import { api, type CurrentUser, friendlyError } from '../../../lib/api-client';
import type {
  CandidateProfile,
  Category,
  JobCard,
  JobDiscoveryMeta,
  Place,
} from '../../../lib/types';

/** Where a search starts when nothing else says: the first market's capital. */
const FALLBACK: Origin = { kind: 'point', lat: 27.7172, lng: 85.324, label: 'Kathmandu' };

/** The city of the browser's time zone (Europe/Paris -> Paris), if it is a known place. */
async function timeZoneOrigin(): Promise<Origin | null> {
  const city = timeZoneCity(browserTimeZone());
  return city ? resolvePlace({ name: city }) : null;
}

const DEFAULT_FILTERS: Filters = { q: '', categoryId: '', employmentType: '', sort: 'newest' };

interface Filters {
  q: string;
  categoryId: string;
  employmentType: string;
  sort: 'newest' | 'oldest' | 'best' | 'nearest';
}

/** A starting place from the URL: coordinates, or a town name to look up. */
export type InitialPlace = { lat: number; lng: number; label: string } | { name: string } | null;

async function resolvePlace(place: InitialPlace): Promise<Origin | null> {
  if (!place) return null;
  if ('lat' in place) return { kind: 'point', ...place };
  const res = await api<{ data: Place[] }>(
    `/locations/search?q=${encodeURIComponent(place.name)}`,
  ).catch(() => null);
  const hit = res?.data[0];
  return hit ? { kind: 'point', lat: hit.lat, lng: hit.lng, label: placeLabel(hit) } : null;
}

export function JobSearch({
  initialQuery = '',
  initialCategory = '',
  initialPlace = null,
}: {
  initialQuery?: string;
  /** A category slug. */
  initialCategory?: string;
  initialPlace?: InitialPlace;
}) {
  const [me, setMe] = useState<{ signedIn: boolean; hasLocation: boolean } | null>(null);
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [radiusKm, setRadiusKm] = useState(5);
  const [filters, setFilters] = useState<Filters>({
    q: initialQuery,
    categoryId: '',
    employmentType: '',
    sort: 'newest',
  });
  const [categories, setCategories] = useState<Category[]>([]);
  const [jobs, setJobs] = useState<JobCard[]>([]);
  const [meta, setMeta] = useState<JobDiscoveryMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [view, setView] = useState<'list' | 'map'>('list');
  const { maxSearchRadiusKm } = usePlatformConfig();
  /** The Custom distance box is open (or the radius is not one of the stops). */
  const [customOpen, setCustomOpen] = useState(false);
  const [customKm, setCustomKm] = useState('');
  const isStop = (RADIUS_STOPS_KM as readonly number[]).includes(radiusKm);
  /** Only the newest search may update the page; slower earlier ones are ignored. */
  const latest = useRef(0);
  const lastParams = useRef<Params | null>(null);

  interface Params {
    origin: Origin;
    radiusKm: number;
    filters: Filters;
    cursor?: number;
  }

  // Runs from event handlers (and once on load), never from an effect.
  const run = async (params: Params) => {
    const { origin: o, radiusKm: r, filters: f, cursor } = params;
    const id = ++latest.current;
    lastParams.current = params;
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ data: JobCard[]; meta: JobDiscoveryMeta }>('/discovery/jobs', {
        body: {
          origin: o.kind === 'profile' ? 'profile' : { lat: o.lat, lng: o.lng },
          radiusKm: r,
          q: f.q || undefined,
          categoryId: f.categoryId || undefined,
          employmentTypes: f.employmentType ? [f.employmentType] : [],
          sort: f.sort,
          ...(cursor ? { cursor } : {}),
        },
      });
      if (id !== latest.current) return;
      setJobs((prev) => (cursor ? [...prev, ...res.data] : res.data));
      setMeta((prev) => (cursor && prev ? { ...res.meta, remote: prev.remote } : res.meta));
    } catch (e) {
      if (id !== latest.current) return;
      setError(friendlyError(e, 'Search failed.'));
    } finally {
      if (id === latest.current) setLoading(false);
    }
  };

  // Who is searching: signed-in seekers with a location start from it.
  useEffect(() => {
    // The first search uses what the URL asked for: keyword, category and place.
    const cats = api<{ data: Category[] }>('/taxonomy/job-categories').then(
      (r) => {
        setCategories(r.data);
        return r.data;
      },
      () => [] as Category[],
    );
    const firstFilters = cats.then((list): Filters => {
      const categoryId = list.find((c) => c.slug === initialCategory)?.id ?? '';
      const f = { ...DEFAULT_FILTERS, q: initialQuery, categoryId };
      if (categoryId) setFilters((cur) => ({ ...cur, categoryId }));
      return f;
    });
    // If the visitor searched before the first search was ready, theirs wins.
    const first = (params: Params) => {
      if (latest.current === 0) void run(params);
    };
    const asked = resolvePlace(initialPlace);
    api<{ data: CurrentUser }>('/me')
      .then(async () => {
        const profile = await api<{ data: CandidateProfile }>('/candidates/me').catch(() => null);
        const hasLocation = Boolean(profile?.data.location);
        setMe({ signedIn: true, hasLocation });
        const r = profile?.data.preferredRadiusKm ?? 5;
        const o: Origin =
          (await asked) ??
          (hasLocation
            ? { kind: 'profile', label: 'My profile location' }
            : ((await timeZoneOrigin()) ?? FALLBACK));
        const f = await firstFilters;
        if (latest.current > 0) return;
        setRadiusKm(r);
        setOrigin(o);
        first({ origin: o, radiusKm: r, filters: f });
      })
      .catch(async () => {
        setMe({ signedIn: false, hasLocation: false });
        const o = (await asked) ?? (await timeZoneOrigin()) ?? FALLBACK;
        const f = await firstFilters;
        if (latest.current > 0) return;
        setOrigin(o);
        first({ origin: o, radiusKm: 5, filters: f });
      });
    // Runs once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const update = (patch: Partial<Omit<Params, 'cursor'>>) => {
    const next = { origin: origin ?? FALLBACK, radiusKm, filters, ...patch };
    if (patch.origin) setOrigin(patch.origin);
    if (patch.radiusKm) setRadiusKm(patch.radiusKm);
    if (patch.filters) setFilters(patch.filters);
    void run(next);
  };

  const pins: MapPin[] = useMemo(
    () =>
      jobs.flatMap((j) =>
        j.workplace
          ? [
              {
                id: j.id,
                lat: j.workplace.lat,
                lng: j.workplace.lng,
                title: j.title,
                subtitle: j.organization.name,
                href: `/jobs/${j.id}`,
              },
            ]
          : [],
      ),
    [jobs],
  );
  const mapOrigin = origin?.kind === 'point' ? { lat: origin.lat, lng: origin.lng } : null;

  return (
    <div className="space-y-6">
      <div className="nf-hero relative overflow-hidden rounded-3xl px-6 pt-8 pb-20 shadow-xl shadow-primary/10 sm:px-10">
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <div className="relative flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
              Job search
            </p>
            <h1 className="mt-2 text-3xl font-bold tracking-tight sm:text-4xl">
              Jobs <span className="nf-gradient-text">near you</span>
            </h1>
            <p className="mt-2 max-w-xl text-sm text-white/75 sm:text-base">
              Pick a place and how far you can travel. Your location is used for this search only.
            </p>
          </div>
          <div className="nf-glass flex items-center gap-2 rounded-full px-4 py-2 text-sm">
            <span aria-hidden className="relative flex size-2">
              <span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            Newest first, sort any way you like
          </div>
        </div>
      </div>

      <section
        aria-label="Search"
        className="nf-card relative z-10 mx-2 -mt-20 space-y-4 p-4 shadow-xl shadow-primary/10 sm:mx-6 sm:p-5"
      >
        <PlacePicker
          value={origin}
          onChange={(o) => update({ origin: o })}
          allowProfile={Boolean(me?.hasLocation)}
        />
        <div className="space-y-2">
          <div role="group" aria-label="Distance" className="flex flex-wrap gap-2">
            {RADIUS_STOPS_KM.map((km) => (
              <button
                key={km}
                type="button"
                aria-pressed={radiusKm === km && !customOpen}
                onClick={() => {
                  setCustomOpen(false);
                  update({ radiusKm: km });
                }}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-sm font-medium transition',
                  radiusKm === km && !customOpen
                    ? 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-md shadow-primary/30'
                    : 'border-border hover:border-primary/40 hover:bg-primary/5',
                )}
              >
                {km} km
              </button>
            ))}
            <button
              type="button"
              aria-pressed={customOpen || !isStop}
              aria-expanded={customOpen}
              onClick={() => {
                setCustomKm(String(isStop ? Math.min(250, maxSearchRadiusKm) : radiusKm));
                setCustomOpen((v) => !v);
              }}
              className={cn(
                'rounded-full border px-3.5 py-1.5 text-sm font-medium transition',
                customOpen || !isStop
                  ? 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-md shadow-primary/30'
                  : 'border-dashed border-border hover:border-primary/40 hover:bg-primary/5',
              )}
            >
              {!isStop && !customOpen ? `Custom: ${radiusKm} km` : 'Custom…'}
            </button>
          </div>
          {customOpen ? (
            <form
              className="flex flex-wrap items-end gap-3 rounded-xl bg-primary/5 p-3"
              onSubmit={(e) => {
                e.preventDefault();
                const km = Math.round(Number(customKm));
                if (!Number.isFinite(km) || km < MIN_RADIUS_KM) return;
                const clamped = Math.min(km, maxSearchRadiusKm);
                setCustomKm(String(clamped));
                setCustomOpen(false);
                update({ radiusKm: clamped });
              }}
            >
              <label className="grid gap-1 text-sm">
                <span className="font-medium">Custom distance (km)</span>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={MIN_RADIUS_KM}
                  max={maxSearchRadiusKm}
                  step={1}
                  required
                  value={customKm}
                  onChange={(e) => setCustomKm(e.target.value)}
                  className="w-36"
                />
              </label>
              <Button type="submit" size="sm">
                Search this far
              </Button>
              <p className="basis-full text-xs text-muted-foreground">
                Up to {maxSearchRadiusKm} km. To search around another town or city, change the
                place above, or click the map to search from that point.
              </p>
            </form>
          ) : null}
        </div>
        <form
          className="grid gap-3 sm:grid-cols-[1fr_12rem_10rem_10rem_auto]"
          onSubmit={(e) => {
            e.preventDefault();
            update({});
          }}
        >
          <label className="sr-only" htmlFor="job-q">
            Job title or keyword
          </label>
          <Input
            id="job-q"
            placeholder="Job title or keyword"
            value={filters.q}
            onChange={(e) => setFilters((f) => ({ ...f, q: e.target.value }))}
          />
          <Select
            aria-label="Category"
            value={filters.categoryId}
            onChange={(e) => update({ filters: { ...filters, categoryId: e.target.value } })}
          >
            <option value="">All categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Job type"
            value={filters.employmentType}
            onChange={(e) => update({ filters: { ...filters, employmentType: e.target.value } })}
          >
            <option value="">Any job type</option>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {LABELS.employmentType[t]}
              </option>
            ))}
          </Select>
          <Select
            aria-label="Sort by"
            value={filters.sort}
            onChange={(e) =>
              update({ filters: { ...filters, sort: e.target.value as Filters['sort'] } })
            }
          >
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="best">Best match</option>
            <option value="nearest">Nearest</option>
          </Select>
          <Button type="submit">Search</Button>
        </form>
      </section>

      {me && !me.signedIn ? (
        <Alert>
          <Link href="/login?next=/jobs" className="font-medium underline">
            Log in
          </Link>{' '}
          and build your profile to see how well each job matches you.
        </Alert>
      ) : null}
      {me?.signedIn && meta && !meta.hasProfile ? (
        <Alert>
          <Link href="/profile" className="font-medium underline">
            Build your profile
          </Link>{' '}
          to see match scores.
        </Alert>
      ) : null}
      {error ? (
        <Alert tone="danger">
          <span className="flex flex-wrap items-center justify-between gap-2">
            <span>{error}</span>
            <button
              type="button"
              onClick={() => lastParams.current && void run(lastParams.current)}
              className="rounded-md border border-current px-2.5 py-1 text-sm font-medium"
            >
              Try again
            </button>
          </span>
        </Alert>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm font-medium text-muted-foreground" aria-live="polite">
          {loading && !jobs.length
            ? 'Searching...'
            : meta
              ? `${meta.total} ${meta.total === 1 ? 'job' : 'jobs'} within ${meta.radiusKm} km`
              : ''}
        </p>
        <div role="group" aria-label="View" className="flex gap-1 lg:hidden">
          {(['list', 'map'] as const).map((v) => (
            <Button
              key={v}
              size="sm"
              variant={view === v ? 'primary' : 'outline'}
              onClick={() => setView(v)}
            >
              {v === 'list' ? 'List' : 'Map'}
            </Button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-[1fr_26rem]">
        <div className={cn('space-y-3', view === 'map' && 'hidden lg:block')}>
          {jobs.map((job) => (
            <JobCardView key={job.id} job={job} />
          ))}
          {meta && !loading && jobs.length === 0 ? (
            <p className="nf-card border-dashed p-8 text-center text-sm text-muted-foreground">
              No jobs within {meta.radiusKm} km yet.
              {meta.radiusKm < maxSearchRadiusKm ? (
                <>
                  {' '}
                  <button
                    type="button"
                    className="font-medium text-primary underline-offset-4 hover:underline"
                    onClick={() => {
                      setCustomKm(
                        String(Math.min(maxSearchRadiusKm, Math.max(150, meta.radiusKm * 2))),
                      );
                      setCustomOpen(true);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }}
                  >
                    Search farther
                  </button>
                </>
              ) : null}
            </p>
          ) : null}
          {meta?.expansion.some((x) => x.count > meta.total) ? (
            <div className="flex flex-wrap gap-2">
              {meta.expansion
                .filter((x) => x.count > meta.total)
                .map((x) => (
                  <Button
                    key={x.radiusKm}
                    variant="outline"
                    onClick={() => update({ radiusKm: x.radiusKm })}
                  >
                    Search {x.radiusKm} km to see {x.count - meta.total} more
                  </Button>
                ))}
            </div>
          ) : null}
          {meta?.nextCursor ? (
            <Button
              variant="outline"
              disabled={loading}
              onClick={() =>
                void run({
                  origin: origin ?? FALLBACK,
                  radiusKm,
                  filters,
                  cursor: meta.nextCursor!,
                })
              }
            >
              Show more
            </Button>
          ) : null}
          {meta?.remote.length ? (
            <section aria-labelledby="remote-heading" className="space-y-3 pt-4">
              <h2 id="remote-heading" className="font-semibold">
                Remote jobs
              </h2>
              {meta.remote.map((job) => (
                <JobCardView key={job.id} job={job} />
              ))}
            </section>
          ) : null}
        </div>
        <div className={cn(view === 'list' && 'hidden lg:block')}>
          <div className="overflow-hidden rounded-2xl border border-border shadow-lg shadow-primary/5 lg:sticky lg:top-20">
            <JobMap
              pins={pins}
              origin={mapOrigin}
              radiusKm={radiusKm}
              onPick={(p) =>
                update({
                  origin: { kind: 'point', ...p, label: 'the point you picked on the map' },
                })
              }
              className="h-[28rem]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}
