'use client';

import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserTimeZone, timeZoneCity } from '@/lib/geo';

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

  const locate = () => {
    setHint(null);
    if (!navigator.geolocation) {
      setHint('This browser cannot share its location. Type a town instead.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocating(false);
        jobs({ lat: pos.coords.latitude.toFixed(4), lng: pos.coords.longitude.toFixed(4) });
      },
      () => {
        setLocating(false);
        setHint('Location was not shared. Type a town instead.');
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  const tabs: { key: Mode; label: string; icon: string; show: boolean }[] = [
    { key: 'jobs', label: 'Find jobs', icon: '💼', show: true },
    { key: 'people', label: 'Find candidates', icon: '🧑‍💼', show: true },
    { key: 'places', label: 'Places nearby', icon: '📍', show: places.length > 0 },
  ];

  return (
    <div className="mt-8 max-w-2xl">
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
                'inline-flex items-center gap-1.5 rounded-t-xl px-4 py-2 text-sm font-medium transition',
                mode === t.key
                  ? 'bg-surface text-primary shadow-[0_-4px_12px_-6px_rgb(102_41_250/0.25)]'
                  : 'text-muted-foreground hover:bg-primary/5 hover:text-primary',
              )}
            >
              <span aria-hidden>{t.icon}</span>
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
        className="flex flex-col gap-2 rounded-2xl rounded-tl-none bg-white p-2 text-foreground border border-primary/10 shadow-2xl shadow-primary/15 sm:flex-row sm:items-center"
      >
        {mode === 'people' ? (
          <p className="flex-1 px-3 py-3 text-sm text-muted-foreground">
            Search job seekers around any of your branches, ranked by skills and distance.
          </p>
        ) : mode === 'places' ? (
          <label className="flex flex-1 items-center gap-2 rounded-xl px-3 focus-within:bg-muted">
            <span aria-hidden className="text-lg">
              🧭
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
              <span aria-hidden className="text-lg">
                🔎
              </span>
              <span className="sr-only">Job title or keyword</span>
              <input
                name="q"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                maxLength={100}
                placeholder="Job title, skill or company"
                className="h-12 w-full bg-transparent text-base outline-none placeholder:text-muted-foreground"
              />
            </label>
            <span aria-hidden className="hidden h-8 w-px bg-border sm:block" />
            <label className="flex flex-1 items-center gap-2 rounded-xl px-3 focus-within:bg-muted">
              <span aria-hidden className="text-lg">
                📍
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
          className="h-12 rounded-xl bg-gradient-to-r from-primary to-[#8b5cf6] px-6 font-semibold text-white shadow-lg shadow-primary/30 transition hover:brightness-110"
        >
          {mode === 'jobs' ? 'Search jobs' : mode === 'people' ? 'Find candidates' : 'Explore'}
        </button>
      </form>
      {mode === 'jobs' ? (
        <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            onClick={locate}
            disabled={locating}
            className="inline-flex items-center gap-1.5 rounded-full bg-accent px-3 py-1.5 font-semibold text-accent-foreground shadow-md shadow-accent/30 transition hover:bg-accent-hover disabled:opacity-60"
          >
            <span aria-hidden>◎</span> {locating ? 'Finding you…' : 'Jobs near my location'}
          </button>
          <span className="text-muted-foreground">Popular:</span>
          {POPULAR.map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => jobs({ near: near.trim() }, t)}
              className="rounded-full border border-border bg-surface px-3 py-1.5 text-foreground transition hover:-translate-y-0.5 hover:border-primary/40 hover:text-primary"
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
          Your location is used for one search only and never stored.
        </p>
      )}
    </div>
  );
}
