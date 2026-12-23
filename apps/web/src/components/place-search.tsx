'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { api } from '@/lib/api-client';
import { placeLabel } from '@/lib/geo';
import type { Place } from '@/lib/types';

/**
 * Search box for any town, neighbourhood or city in the world. Keyboard
 * friendly: arrows move through results, Enter picks, Escape closes.
 */
export function PlaceSearch({
  onPick,
  label = 'Search a place',
  placeholder = 'Search a city, town or area…',
  id: givenId,
  showLabel = false,
}: {
  onPick: (p: Place) => void;
  label?: string;
  placeholder?: string;
  id?: string;
  showLabel?: boolean;
}) {
  const autoId = useId();
  const id = givenId ?? autoId;
  const listId = `${id}-results`;
  const [q, setQ] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(false);
  const latest = useRef(0);

  useEffect(() => {
    const text = q.trim();
    if (text.length < 2) return;
    const ticket = ++latest.current;
    const t = setTimeout(() => {
      setLoading(true);
      api<{ data: Place[] }>(`/locations/search?q=${encodeURIComponent(text)}`)
        .then(
          (res) => ticket === latest.current && (setResults(res.data), setActive(0)),
          () => ticket === latest.current && setResults([]),
        )
        .finally(() => ticket === latest.current && setLoading(false));
    }, 200);
    return () => clearTimeout(t);
  }, [q]);

  const open = q.trim().length >= 2;
  const pick = (p: Place) => {
    onPick(p);
    setQ('');
    setResults([]);
  };

  return (
    <div className="relative">
      <label htmlFor={id} className={showLabel ? 'mb-1.5 block text-sm font-medium' : 'sr-only'}>
        {label}
      </label>
      <input
        id={id}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (!open || !results.length) return;
          if (e.key === 'ArrowDown') {
            e.preventDefault();
            setActive((a) => (a + 1) % results.length);
          } else if (e.key === 'ArrowUp') {
            e.preventDefault();
            setActive((a) => (a - 1 + results.length) % results.length);
          } else if (e.key === 'Enter') {
            e.preventDefault();
            pick(results[active]!);
          } else if (e.key === 'Escape') {
            setQ('');
          }
        }}
        placeholder={placeholder}
        autoComplete="off"
        role="combobox"
        aria-expanded={open && results.length > 0}
        aria-controls={listId}
        aria-autocomplete="list"
        className="h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
      />
      {open ? (
        <ul
          id={listId}
          role="listbox"
          className="absolute z-30 mt-1 max-h-64 w-full overflow-auto rounded-xl border border-border bg-surface py-1 text-sm shadow-sm"
        >
          {results.map((p, i) => (
            <li key={p.id} role="option" aria-selected={i === active}>
              <button
                type="button"
                className={`block w-full px-3 py-2 text-left hover:bg-muted ${i === active ? 'bg-muted' : ''}`}
                onMouseEnter={() => setActive(i)}
                onClick={() => pick(p)}
              >
                <span className="font-medium">{p.name}</span>
                <span className="text-muted-foreground">{placeLabel(p).slice(p.name.length)}</span>
              </button>
            </li>
          ))}
          {!results.length ? (
            <li className="px-3 py-2 text-muted-foreground">
              {loading ? 'Searching…' : 'No places found. Try a nearby city.'}
            </li>
          ) : null}
        </ul>
      ) : null}
    </div>
  );
}
