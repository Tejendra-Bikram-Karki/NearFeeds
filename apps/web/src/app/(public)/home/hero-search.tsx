'use client';

import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { browserTimeZone, timeZoneCity } from '@/lib/geo';

/** Suggestions; the visitor's own city (from their time zone) goes first. */
const CITIES = ['London', 'New York', 'Dubai', 'Singapore', 'Kathmandu', 'Sydney', 'Toronto'];

/**
 * The landing search: what (keyword) and where (a town or the device's
 * position, asked for only when the visitor taps the button).
 */
export function HeroSearch() {
  const router = useRouter();
  const [q, setQ] = useState('');
  const [near, setNear] = useState('');
  const [locating, setLocating] = useState(false);
  const [hint, setHint] = useState<string | null>(null);
  const [towns, setTowns] = useState(CITIES);
  useEffect(() => {
    const mine = timeZoneCity(browserTimeZone());
    if (mine) queueMicrotask(() => setTowns([mine, ...CITIES.filter((c) => c !== mine)]));
  }, []);

  const go = (extra: Record<string, string>) => {
    const p = new URLSearchParams();
    if (q.trim()) p.set('q', q.trim());
    for (const [k, v] of Object.entries(extra)) if (v) p.set(k, v);
    router.push(`/jobs${p.size ? `?${p.toString()}` : ''}` as Route);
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
        go({
          lat: pos.coords.latitude.toFixed(4),
          lng: pos.coords.longitude.toFixed(4),
        });
      },
      () => {
        setLocating(false);
        setHint('Location was not shared. Type a town instead.');
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 300_000 },
    );
  };

  return (
    <div className="mt-8 max-w-2xl">
      <form
        role="search"
        aria-label="Search jobs"
        onSubmit={(e) => {
          e.preventDefault();
          go({ near: near.trim() });
        }}
        className="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-2 shadow-xl shadow-primary/10 sm:flex-row sm:items-center"
      >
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
            placeholder="Job title or keyword"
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
        <button
          type="submit"
          className={cn(buttonVariants({ size: 'lg' }), 'h-12 rounded-xl px-6')}
        >
          Search
        </button>
      </form>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
        <button
          type="button"
          onClick={locate}
          disabled={locating}
          className="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary-soft px-3 py-1.5 font-medium text-primary transition hover:bg-primary hover:text-primary-foreground disabled:opacity-60"
        >
          <span aria-hidden>◎</span> {locating ? 'Finding you...' : 'Jobs near my location'}
        </button>
        {towns.slice(0, 4).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => go({ near: t })}
            className="rounded-full border border-border bg-surface px-3 py-1.5 text-muted-foreground transition hover:border-primary/40 hover:text-foreground"
          >
            {t}
          </button>
        ))}
      </div>
      {hint ? (
        <p role="status" className="mt-2 text-sm text-warning">
          {hint}
        </p>
      ) : (
        <p className="mt-2 text-xs text-muted-foreground">
          Your location is used for this search only and never stored.
        </p>
      )}
    </div>
  );
}
