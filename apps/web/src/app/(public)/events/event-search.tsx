'use client';

import { Icon } from '@/components/icon';
import { DistancePicker } from '@/components/distance-picker';
import { EventCardView } from '@/components/event-card';
import { JobMap, type MapPin } from '@/components/map/job-map';
import { type Origin, PlacePicker } from '@/components/place-picker';
import { api, friendlyError } from '@/lib/api-client';
import { type EventCard, type EventPage, eventWhen } from '@/lib/events';
import { NEARBY_PAGE_WAIT_MS, nearbyPosition, nearbyProblem } from '@/lib/geo';
import {
  EVENT_RULES,
  EVENT_TYPE_ICON,
  EVENT_TYPE_LABELS,
  EVENT_TYPES,
  EVENT_WHEN,
  EVENT_WHEN_LABELS,
  type EventType,
  type EventWhen,
} from '@nearfeeds/constants';
import { Button, cn, Input } from '@nearfeeds/ui';
import { type FormEvent, useEffect, useMemo, useRef, useState } from 'react';

type Sort = 'soonest' | 'nearest' | 'newest';

const chip = (active: boolean) =>
  cn(
    'rounded-full border px-3 py-1.5 text-sm font-medium whitespace-nowrap transition',
    active
      ? 'border-transparent bg-primary text-primary-foreground shadow-sm'
      : 'border-border hover:border-primary/40 hover:bg-primary/5',
  );

/**
 * Upcoming events around the visitor: the server renders the soonest ones
 * anywhere, then the page asks for the visitor's location and searches
 * within 20 km. Distance, type, dates and price narrow it down.
 */
export function EventSearch({ initial }: { initial: EventPage }) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [radiusKm, setRadiusKm] = useState<number>(EVENT_RULES.defaultRadiusKm);
  const [q, setQ] = useState('');
  const [type, setType] = useState<EventType | null>(null);
  const [when, setWhen] = useState<EventWhen>('upcoming');
  const [free, setFree] = useState(false);
  const [sort, setSort] = useState<Sort>('soonest');
  const [locating, setLocating] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const [items, setItems] = useState<EventCard[]>(initial.data);
  const [total, setTotal] = useState(initial.total);
  const [page, setPage] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [view, setView] = useState<'list' | 'map'>('list');
  const latest = useRef(0);

  type Opts = {
    where?: Origin | null;
    km?: number;
    t?: EventType | null;
    w?: EventWhen;
    f?: boolean;
    s?: Sort;
  };
  async function load(next: number, o: Opts = {}) {
    const where = o.where !== undefined ? o.where : origin;
    const id = ++latest.current;
    setBusy(true);
    setError(null);
    const params = new URLSearchParams({
      page: String(next),
      radiusKm: String(o.km ?? radiusKm),
      when: o.w ?? when,
    });
    const s = o.s ?? sort;
    params.set('sort', s === 'nearest' && where?.kind !== 'point' ? 'soonest' : s);
    const t = o.t !== undefined ? o.t : type;
    if (t) params.set('type', t);
    if (o.f ?? free) params.set('free', 'true');
    if (q.trim()) params.set('q', q.trim());
    if (where?.kind === 'point') {
      params.set('lat', String(where.lat));
      params.set('lng', String(where.lng));
    }
    try {
      const res = await api<EventPage>(`/events?${params}`);
      if (id !== latest.current) return;
      setItems((cur) => (next === 1 ? res.data : [...cur, ...res.data]));
      setTotal(res.total);
      setPage(next);
    } catch (e) {
      if (id === latest.current) setError(friendlyError(e, 'Search failed. Try again.'));
    } finally {
      if (id === latest.current) setBusy(false);
    }
  }

  useEffect(() => {
    const around = (pos: { lat: number; lng: number }) => {
      if (latest.current > 0) return;
      const o: Origin = {
        kind: 'point',
        lat: pos.lat,
        lng: pos.lng,
        label: 'Your current location',
      };
      setNotice(null);
      setOrigin(o);
      void load(1, { where: o });
    };
    void nearbyPosition({ waitMs: NEARBY_PAGE_WAIT_MS, onLate: around }).then((pos) => {
      setLocating(false);
      if (pos.ok) around(pos);
      else if (latest.current === 0) setNotice(nearbyProblem(pos.reason));
    });
    // Runs once on load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pins = useMemo<MapPin[]>(
    () =>
      items.map((e) => ({
        id: e.id,
        lat: e.pin.lat,
        lng: e.pin.lng,
        title: e.title,
        subtitle: eventWhen(e),
        href: `/events/${e.id}`,
      })),
    [items],
  );
  const mapOrigin = origin?.kind === 'point' ? { lat: origin.lat, lng: origin.lng } : null;

  const submit = (e: FormEvent) => {
    e.preventDefault();
    void load(1);
  };

  return (
    <section aria-label="Search events" className="space-y-6">
      <form onSubmit={submit} className="nf-card space-y-4 p-4 shadow-sm sm:p-5">
        <PlacePicker
          value={origin}
          onChange={(o) => {
            setOrigin(o);
            setNotice(null);
            void load(1, { where: o });
          }}
          allowProfile={false}
          busy={locating}
          notice={notice}
        />
        {origin?.kind === 'point' ? (
          <DistancePicker
            value={radiusKm}
            stops={EVENT_RULES.radiusStopsKm}
            onChange={(km) => {
              setRadiusKm(km);
              void load(1, { km });
            }}
            hint="To look around another town, change the place above, or tap the map."
          />
        ) : null}
        <div className="flex flex-wrap gap-2">
          <label htmlFor="events-q" className="sr-only">
            What are you looking for?
          </label>
          <Input
            id="events-q"
            className="min-w-56 flex-1"
            placeholder="Topic, venue or keyword, for example hackathon"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" disabled={busy}>
            {busy ? 'Searching...' : 'Search'}
          </Button>
        </div>
        <div
          role="group"
          aria-label="Kind of event"
          className="-mx-1 flex gap-2 overflow-x-auto px-1 pb-1"
        >
          <button
            type="button"
            aria-pressed={type === null}
            className={chip(type === null)}
            onClick={() => {
              setType(null);
              void load(1, { t: null });
            }}
          >
            All events
          </button>
          {EVENT_TYPES.map((t) => (
            <button
              key={t}
              type="button"
              aria-pressed={type === t}
              className={chip(type === t)}
              onClick={() => {
                const next = type === t ? null : t;
                setType(next);
                void load(1, { t: next });
              }}
            >
              <Icon name={EVENT_TYPE_ICON[t]} /> {EVENT_TYPE_LABELS[t]}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div role="group" aria-label="When" className="flex flex-wrap gap-2">
            {EVENT_WHEN.map((w) => (
              <button
                key={w}
                type="button"
                aria-pressed={when === w}
                className={chip(when === w)}
                onClick={() => {
                  setWhen(w);
                  void load(1, { w });
                }}
              >
                {EVENT_WHEN_LABELS[w]}
              </button>
            ))}
          </div>
          <label className="ml-auto flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={free}
              onChange={(e) => {
                setFree(e.target.checked);
                void load(1, { f: e.target.checked });
              }}
            />
            Free entry only
          </label>
        </div>
      </form>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {total === 0
            ? 'No events match yet. Try a wider distance, other dates, or host one yourself.'
            : `${total.toLocaleString('en-IN')} ${total === 1 ? 'event' : 'events'}${
                origin?.kind === 'point' ? ` within ${radiusKm} km of ${origin.label}` : ''
              }`}
        </p>
        <div className="ml-auto flex flex-wrap items-center gap-2">
          <label htmlFor="events-sort" className="sr-only">
            Sort
          </label>
          <select
            id="events-sort"
            value={sort}
            onChange={(e) => {
              const s = e.target.value as Sort;
              setSort(s);
              void load(1, { s });
            }}
            className="h-9 rounded-full border border-border bg-surface px-3 text-sm"
          >
            <option value="soonest">Soonest first</option>
            {origin?.kind === 'point' ? <option value="nearest">Nearest first</option> : null}
            <option value="newest">Newly added</option>
          </select>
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
      </div>
      {error ? <p className="text-sm text-danger">{error}</p> : null}

      {items.length && view === 'map' ? (
        <JobMap
          pins={pins}
          origin={mapOrigin}
          radiusKm={mapOrigin ? radiusKm : undefined}
          onPick={(p) => {
            const o: Origin = { kind: 'point', ...p, label: 'the point you picked on the map' };
            setOrigin(o);
            void load(1, { where: o });
          }}
          className="h-[32rem] rounded-2xl"
          label="Map of events"
          linkLabel="Open event"
          fitPins
        />
      ) : null}
      {items.length && view === 'list' ? (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((e) => (
            <li key={e.id}>
              <EventCardView event={e} />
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
