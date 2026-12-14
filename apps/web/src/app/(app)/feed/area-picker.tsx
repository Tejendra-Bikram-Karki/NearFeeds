'use client';

import { useEffect, useId, useState } from 'react';
import { api } from '@/lib/api-client';
import type { Place } from '@/lib/types';

/** Search box for a town or neighbourhood. Calls onPick with the chosen place. */
export function AreaPicker({
  onPick,
  label = 'Change area',
}: {
  onPick: (p: Place) => void;
  label?: string;
}) {
  const id = useId();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    const t = setTimeout(() => {
      api<{ data: Place[] }>(`/locations/search?q=${encodeURIComponent(text)}`).then(
        (res) => setResults(res.data),
        () => setResults([]),
      );
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  return (
    <div className="relative">
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search a town or area…"
        autoComplete="off"
        className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
      />
      {q.trim().length >= 2 && results.length ? (
        <ul className="absolute z-20 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-surface py-1 text-sm shadow-lg">
          {results.map((p) => (
            <li key={p.id}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left hover:bg-muted"
                onClick={() => {
                  onPick(p);
                  setQ('');
                  setResults([]);
                }}
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-muted-foreground">, {p.district}</span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

const AREA_KEY = 'nf.feed.area';

/** The area the feed is centred on, remembered on this device. Defaults to Kathmandu. */
export function useFeedArea() {
  const [area, setAreaState] = useState<Place | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(AREA_KEY);
    if (saved) {
      try {
        const p = JSON.parse(saved) as Place;
        if (p && typeof p.id === 'string') {
          queueMicrotask(() => setAreaState(p));
          return;
        }
      } catch {
        // Fall through to the default.
      }
    }
    api<{ data: Place[] }>('/locations/search?q=Kathmandu').then(
      (res) => setAreaState(res.data.find((p) => p.name === 'Kathmandu') ?? res.data[0] ?? null),
      () => undefined,
    );
  }, []);

  const setArea = (p: Place) => {
    window.localStorage.setItem(AREA_KEY, JSON.stringify(p));
    setAreaState(p);
  };
  return [area, setArea] as const;
}
