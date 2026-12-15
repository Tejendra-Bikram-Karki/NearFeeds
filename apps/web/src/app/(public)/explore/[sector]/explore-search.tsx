'use client';

import { Button, Input } from '@nearfeeds/ui';
import { type FormEvent, useState } from 'react';
import { ListingCardView } from '../../../../components/listing-card';
import { type Origin, PlacePicker } from '../../../../components/place-picker';
import { api } from '../../../../lib/api-client';
import type { ListingCard, ListingPage } from '../../../../lib/types';

const RADII = [2, 5, 10, 25, 50];

/**
 * Nearby search in one sector. The server renders the newest listings; once
 * someone picks a place, results come from the API, nearest first.
 */
export function ExploreSearch({
  sector,
  sectorName,
  category,
  initial,
}: {
  sector: string;
  sectorName: string;
  category?: string | undefined;
  initial: ListingPage;
}) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [q, setQ] = useState('');
  const [radiusKm, setRadiusKm] = useState(10);
  const [items, setItems] = useState<ListingCard[]>(initial.data);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(next: number, where: Origin | null = origin) {
    setBusy(true);
    setError(null);
    const params = new URLSearchParams({ page: String(next), radiusKm: String(radiusKm) });
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    if (where?.kind === 'point') {
      params.set('lat', String(where.lat));
      params.set('lng', String(where.lng));
    }
    try {
      const res = await api<ListingPage>(`/explore/${sector}/listings?${params}`);
      setItems((cur) => (next === 1 ? res.data : [...cur, ...res.data]));
      setTotal(res.total);
      setPage(next);
      setSearched(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Search failed. Try again.');
    } finally {
      setBusy(false);
    }
  }

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void load(1);
  };

  return (
    <section aria-label={`Search ${sectorName}`} className="space-y-6">
      <form
        onSubmit={submit}
        className="space-y-3 rounded-2xl border border-border bg-surface p-4 shadow-sm"
      >
        <PlacePicker
          value={origin}
          onChange={(o) => {
            setOrigin(o);
            void load(1, o);
          }}
          allowProfile={false}
        />
        <div className="flex flex-wrap gap-2">
          <label htmlFor="explore-q" className="sr-only">
            What are you looking for?
          </label>
          <Input
            id="explore-q"
            className="min-w-56 flex-1"
            placeholder="Name or keyword, for example momo"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <label htmlFor="explore-radius" className="sr-only">
            Distance
          </label>
          <select
            id="explore-radius"
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {RADII.map((r) => (
              <option key={r} value={r}>
                Within {r} km
              </option>
            ))}
          </select>
          <Button type="submit" disabled={busy}>
            {busy ? 'Searching...' : 'Search'}
          </Button>
        </div>
      </form>

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {total === 0
          ? searched
            ? 'Nothing matches yet. Try a wider distance or another word.'
            : ''
          : `${total.toLocaleString('en-IN')} ${total === 1 ? 'result' : 'results'}${
              origin?.kind === 'point' ? `, nearest to ${origin.label} first` : ', newest first'
            }`}
      </p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {items.length ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((l) => (
            <li key={l.id}>
              <ListingCardView listing={l} />
            </li>
          ))}
        </ul>
      ) : null}
      {items.length < total ? (
        <div className="text-center">
          <Button variant="outline" disabled={busy} onClick={() => void load(page + 1)}>
            Show more
          </Button>
        </div>
      ) : null}
    </section>
  );
}
