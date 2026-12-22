'use client';

import { NEWEST_OLDEST, SortToggle } from '@/components/sort-toggle';
import { DEFAULT_SEARCH_RADIUS_KM } from '@nearfeeds/constants';
import { Button, cn, Input } from '@nearfeeds/ui';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';
import { DistancePicker } from '../../../../components/distance-picker';
import { ListingCardView } from '../../../../components/listing-card';
import { JobMap, type MapPin } from '../../../../components/map/job-map';
import { type Origin, PlacePicker } from '../../../../components/place-picker';
import { api, friendlyError } from '../../../../lib/api-client';
import { NEARBY_PAGE_WAIT_MS, nearbyPosition, nearbyProblem } from '../../../../lib/geo';
import type { ListingCard, ListingPage } from '../../../../lib/types';

/**
 * Nearby search in one sector. The server renders the newest listings; the
 * page then asks for the visitor's location and, if shared, shows what is
 * within 5 km of them. Picking a place or distance searches again.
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
  const [radiusKm, setRadiusKm] = useState(DEFAULT_SEARCH_RADIUS_KM);
  const [locating, setLocating] = useState(true);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  /** Only the newest search may update the page. */
  const latest = useRef(0);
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

  async function load(
    next: number,
    where: Origin | null = origin,
    order: typeof sort = sort,
    km: number = radiusKm,
  ) {
    const id = ++latest.current;
    setBusy(true);
    setError(null);
    const params = new URLSearchParams({ page: String(next), radiusKm: String(km) });
    if (q.trim()) params.set('q', q.trim());
    if (category) params.set('category', category);
    params.set('sort', order === 'nearest' && where?.kind !== 'point' ? 'newest' : order);
    if (where?.kind === 'point') {
      params.set('lat', String(where.lat));
      params.set('lng', String(where.lng));
    }
    try {
      const res = await api<ListingPage>(`/explore/${sector}/listings?${params}`);
      if (id !== latest.current) return;
      setItems((cur) => (next === 1 ? res.data : [...cur, ...res.data]));
      setTotal(res.total);
      setPage(next);
      setSearched(true);
    } catch (e) {
      if (id !== latest.current) return;
      setError(friendlyError(e, 'Search failed. Try again.'));
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }

  // Start around the visitor (the browser asks them). If they already
  // searched or picked a place, theirs wins.
  useEffect(() => {
    const around = (pos: { lat: number; lng: number }) => {
      if (latest.current > 0) return;
      const o: Origin = {
        kind: 'point',
        lat: pos.lat,
        lng: pos.lng,
        label: 'Your current location',
      };
      setLocationNotice(null);
      setOrigin(o);
      void load(1, o);
    };
    void nearbyPosition({ waitMs: NEARBY_PAGE_WAIT_MS, onLate: around }).then((pos) => {
      setLocating(false);
      if (pos.ok) around(pos);
      else if (latest.current === 0) setLocationNotice(nearbyProblem(pos.reason));
    });
    // Runs once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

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
            setLocationNotice(null);
            void load(1, o);
          }}
          allowProfile={false}
          busy={locating}
          notice={locationNotice}
        />
        {origin?.kind === 'point' ? (
          <DistancePicker
            value={radiusKm}
            onChange={(km) => {
              setRadiusKm(km);
              void load(1, origin, sort, km);
            }}
            hint="To search around another town, change the place above, or tap the map."
          />
        ) : null}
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
