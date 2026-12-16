'use client';

import { NEWEST_OLDEST, SortToggle } from '@/components/sort-toggle';
import { Button, cn, Input } from '@nearfeeds/ui';
import { type FormEvent, useMemo, useState } from 'react';
import { ListingCardView } from '../../../../components/listing-card';
import { JobMap, type MapPin } from '../../../../components/map/job-map';
import { type Origin, PlacePicker } from '../../../../components/place-picker';
import { api, friendlyError } from '../../../../lib/api-client';
import { usePlatformConfig } from '../../../../lib/platform';
import type { ListingCard, ListingPage } from '../../../../lib/types';

const RADII = [2, 5, 10, 25, 50, 100, 250, 500, 1000];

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
  const { maxSearchRadiusKm } = usePlatformConfig();
  const [items, setItems] = useState<ListingCard[]>(initial.data);
  const [sort, setSort] = useState<'newest' | 'oldest' | 'nearest'>('newest');
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [searched, setSearched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');
  const pins = useMemo<MapPin[]>(
    () =>
      items.flatMap((l) =>
        l.pin
          ? [
              {
                id: l.id,
                lat: l.pin.lat,
                lng: l.pin.lng,
                title: l.title,
                subtitle: [l.area, l.distanceKm !== null ? `${l.distanceKm} km` : null]
                  .filter(Boolean)
                  .join(' · '),
                href: `/explore/${sector}/${l.id}`,
              },
            ]
          : [],
      ),
    [items, sector],
  );
  const mapOrigin = origin?.kind === 'point' ? { lat: origin.lat, lng: origin.lng } : null;

  async function load(next: number, where: Origin | null = origin, order: typeof sort = sort) {
    setBusy(true);
    setError(null);
    const params = new URLSearchParams({ page: String(next), radiusKm: String(radiusKm) });
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    params.set('sort', order === 'nearest' && where?.kind !== 'point' ? 'newest' : order);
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
      setError(friendlyError(e, 'Search failed. Try again.'));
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
      <form onSubmit={submit} className="nf-card space-y-3 p-4 shadow-lg shadow-primary/5 sm:p-5">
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
            {RADII.filter((r) => r <= maxSearchRadiusKm || r === radiusKm).map((r) => (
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

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {total === 0
            ? searched
              ? 'Nothing matches yet. Try a wider distance or another word.'
              : ''
            : `${total.toLocaleString('en-IN')} ${total === 1 ? 'result' : 'results'}${
                sort === 'nearest' && origin?.kind === 'point'
                  ? `, nearest to ${origin.label} first`
                  : sort === 'oldest'
                    ? ', oldest first'
                    : ', newest first'
              }`}
        </p>
        <SortToggle
          value={sort}
          options={[
            ...NEWEST_OLDEST,
            ...(origin?.kind === 'point' ? [{ value: 'nearest' as const, label: 'Nearest' }] : []),
          ]}
          onChange={(v) => {
            setSort(v);
            void load(1, origin, v);
          }}
          className="ml-auto"
        />
        {items.length ? (
          <div role="group" aria-label="View" className="flex rounded-full bg-muted p-1 text-sm">
            {(['list', 'map'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => setView(v)}
                className={cn(
                  'rounded-full px-4 py-1.5 font-medium transition',
                  view === v
                    ? 'bg-surface shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {v === 'list' ? 'List' : 'Map'}
              </button>
            ))}
          </div>
        ) : null}
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {items.length && view === 'map' ? (
        <div className="space-y-2">
          <JobMap
            pins={pins}
            origin={mapOrigin}
            radiusKm={mapOrigin ? radiusKm : undefined}
            onPick={(p) => {
              const o: Origin = { kind: 'point', ...p, label: 'the point you picked on the map' };
              setOrigin(o);
              void load(1, o);
            }}
            className="h-[32rem] rounded-2xl"
            label={`Map of ${sectorName.toLowerCase()}`}
            linkLabel="View details"
            fitPins
          />
          <p className="text-xs text-muted-foreground">
            Tap the map to search around that spot. Pins show the results loaded so far.
          </p>
        </div>
      ) : null}
      {items.length && view === 'list' ? (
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
