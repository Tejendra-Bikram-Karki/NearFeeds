'use client';

import { Icon } from '@/components/icon';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserTimeZone, nearbyPosition, timeZoneCity } from '@/lib/geo';

const CITIES = ['Kathmandu', 'Pokhara', 'Lalitpur', 'London', 'Dubai', 'Sydney', 'Toronto'];
const POPULAR = ['Cashier', 'Developer', 'Nurse', 'Driver'];

type Mode = 'jobs' | 'people' | 'places';

/**
 * The landing search, built like a job board's: pick what you want (jobs,
 * candidates or places), type what and where, or search around your location.
 */
export function SearchConsole({ places }: { places: { slug: string; name: string }[] }) {
  const router = useRouter();
  const [mode, setMode] = useState<Mode>('jobs');
  const [q, setQ] = useState('');
  const [near, setNear] = useState('');
  const [sector, setSector] = useState(places[0]?.slug ?? '');
  const [locating, setLocating] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [towns, setTowns] = useState(CITIES);
  useEffect(() => {
    const mine = timeZoneCity(browserTimeZone());
    if (mine) queueMicrotask(() => setTowns([mine, ...CITIES.filter((c) => c !== mine)]));
  }, []);

  const jobs = (extra: Record<string, string>, keyword = q) => {
    const p = new URLSearchParams();
    if (keyword.trim()) p.set('q', keyword.trim());
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    router.push(`/jobs${p.size ? `?${p.toString()}` : ''}` as Route);
  };

  const submit = () => {
    if (mode === 'jobs') jobs({ near: near.trim() });
    else if (mode === 'people') router.push('/employer' as Route);
    else router.push((sector ? `/explore/${sector}` : '/explore') as Route);
  };

  const locate = async () => {
    setHint(null);
    setLocating(true);
    const pos = await nearbyPosition();
    setLocating(false);
    if (pos.ok) jobs({ lat: pos.lat.toFixed(3), lng: pos.lng.toFixed(3) });
    else
      setHint(
        pos.reason === 'denied'
          ? 'Location is off for NearFeeds. Allow it in your browser, or type a town instead.'
          : 'We could not find your location. Type a town instead.',
      );
  };

  const tabs: { key: Mode; label: string; show: boolean }[] = [
    { key: 'jobs', label: 'Find jobs', show: true },
    { key: 'people', label: 'Find candidates', show: true },
    { key: 'places', label: 'Places nearby', show: places.length > 0 },
  ];

  return (
    <div className="mt-8 max-w-3xl">
      <div role="tablist" aria-label="What are you looking for" className="flex flex-wrap gap-1">
        {tabs
          .filter((t) => t.show)
          .map((t) => (
            <button
              key={t.key}
              role="tab"
              type="button"
              aria-selected={mode === t.key}
              onClick={() => setMode(t.key)}
              className={cn(
                'inline-flex items-center gap-1.5 rounded-t-xl px-2.5 py-2 text-sm sm:px-4 font-medium transition',
                mode === t.key
                  ? 'bg-surface text-primary'
                  : 'text-muted-foreground hover:bg-primary/5 hover:text-primary',
              )}
            >
              {t.label}
            </button>
          ))}
      </div>
      <form
        role="search"
        aria-label={
          mode === 'jobs' ? 'Search jobs' : mode === 'people' ? 'Find candidates' : 'Search places'
        }
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
        className="flex flex-col gap-2 rounded-xl rounded-tl-none bg-white p-2 text-foreground border border-border sm:flex-row sm:items-center"
      >
        {mode === 'people' ? (
          <p className="flex-1 px-3 py-3 text-sm text-muted-foreground">
            Search job seekers around any of your branches, ranked by skills and distance.
          </p>
        ) : mode === 'places' ? (
          <label className="flex flex-1 items-center gap-2 rounded-xl px-3 focus-within:bg-muted">
            <span aria-hidden className="text-lg text-muted-foreground">
              <Icon name="compass" />
            </span>
            <span className="sr-only">What kind of place</span>
            <select
              value={sector}
              onChange={(e) => setSector(e.target.value)}
              className="h-12 w-full bg-transparent text-base outline-none"
            >
              {places.map((p) => (
                <option key={p.slug} value={p.slug}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className="flex flex-1 items-center gap-2 rounded-xl px-3 focus-within:bg-muted">
              <span aria-hidden className="text-lg text-muted-foreground">
                <Icon name="search" />
              </span>
              <span className="sr-only">Job title or keyword</span>
              <input
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={100}
                placeholder="Job or company"
                className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </label>
            <span aria-hidden className="hidden h-8 w-px bg-border sm:block" />
            <label className="flex flex-1 items-center gap-2 rounded-xl px-3 focus-within:bg-muted">
              <span aria-hidden className="text-lg text-muted-foreground">
                <Icon name="map-pin" />
              </span>
              <span className="sr-only">Town or area</span>
              <input
                name="near"
                value={near}
                onChange={(e) => setNear(e.target.value)}
                maxLength={60}
                list="hero-towns"
                placeholder="Town or area"
                className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
              <datalist id="hero-towns">
                {towns.map((t) => (
                  <option key={t} value={t} />
                ))}
              </datalist>
            </label>
          </>
        )}
        <button
          type="submit"
          className="h-12 rounded-xl bg-primary px-6 font-semibold text-white shadow-sm transition"
        >
          {mode === 'jobs' ? 'Search jobs' : mode === 'people' ? 'Find candidates' : 'Explore'}
        </button>
      </form>
      {mode === 'jobs' ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={() => void locate()}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 font-semibold text-accent-foreground transition hover:bg-accent-hover disabled:opacity-60"
          >
            {locating ? 'Finding your location…' : 'Jobs near my location'}
          </button>
          <span className="text-muted-foreground">Popular:</span>
          {POPULAR.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => jobs({ near: near.trim() }, t)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-foreground transition hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary"
            >
              {t}
            </button>
          ))}
        </div>
      ) : null}
      {hint ? (
        <p role="status" className="mt-2 text-sm text-warning">
          {hint}
        </p>
      ) : (
        <p className="mt-3 text-xs text-muted-foreground">
          Searches start within 5 km of you. Your location is only used to search and is never
          saved.
        </p>
      )}
    </div>
  );
}
