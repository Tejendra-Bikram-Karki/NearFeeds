'use client';

import { Button, Input } from '@nearfeeds/ui';
import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api-client';
import { nearbyPosition, placeLabel } from '../lib/geo';
import type { Place } from '../lib/types';

export type Origin =
  { kind: 'profile'; label: string } | { kind: 'point'; lat: number; lng: number; label: string };

/**
 * Chooses where to search from: a town or neighbourhood, the device's
 * position (used for this search only), or the profile location.
 */
export function PlacePicker({
  value,
  onChange,
  allowProfile,
  busy = false,
  notice = null,
}: {
  value: Origin | null;
  onChange: (origin: Origin) => void;
  allowProfile: boolean;
  /** The page is already asking for the device position. */
  busy?: boolean;
  /** Why the search is not around the person, when location was not shared. */
  notice?: string | null;
}) {
  const listId = useId();
  const inputId = useId();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Place[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) return;
    const timer = setTimeout(() => {
      api<{ data: Place[] }>(`/locations/search?q=${encodeURIComponent(q)}`).then(
        (res) => setResults(res.data),
        () => setResults([]),
      );
    }, 200);
    return () => clearTimeout(timer);
  }, [query]);

  const pick = (place: Place) => {
    onChange({ kind: 'point', lat: place.lat, lng: place.lng, label: placeLabel(place) });
    setQuery('');
    setError(null);
  };
  const choose = (text: string) => {
    const place = results.find((p) => placeLabel(p) === text);
    if (place) pick(place);
  };

  /**
   * People type a town and go straight to Search without picking a suggestion
   * (some phone browsers show none), so use the best match for what they typed.
   */
  const applyTyped = async () => {
    const q = query.trim();
    if (q.length < 2) return;
    const matches = (p: Place) => p.name.toLowerCase().startsWith(q.toLowerCase());
    const hit =
      results.find(matches) ??
      (await api<{ data: Place[] }>(`/locations/search?q=${encodeURIComponent(q)}`).then(
        (res) => res.data[0],
        () => undefined,
      ));
    if (hit) pick(hit);
    else setError(`We could not find "${q}". Try a nearby town or city.`);
  };

  const [locating, setLocating] = useState(false);
  const locateDevice = async () => {
    setError(null);
    setLocating(true);
    const pos = await nearbyPosition();
    setLocating(false);
    if (pos.ok) {
      onChange({ kind: 'point', lat: pos.lat, lng: pos.lng, label: 'Your current location' });
    } else {
      setError(
        pos.reason === 'denied'
          ? 'Location is off for NearFeeds. Allow it in your browser settings, or search for a place instead.'
          : 'We could not find your location. Search for a place instead.',
      );
    }
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-2">
        <label htmlFor={inputId} className="sr-only">
          Search for a place
        </label>
        <Input
          id={inputId}
          list={listId}
          className="min-w-56 flex-1"
          placeholder="Search a town or area, for example Baneshwor"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            choose(e.target.value);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && query.trim()) {
              e.preventDefault();
              void applyTyped();
            }
          }}
          onBlur={() => void applyTyped()}
        />
        <datalist id={listId}>
          {(query.trim().length >= 2 ? results : []).map((p) => (
            <option key={p.id} value={placeLabel(p)} />
          ))}
        </datalist>
        <Button variant="outline" onClick={() => void locateDevice()} disabled={locating || busy}>
          {locating || busy ? 'Finding you…' : 'Use my location'}
        </Button>
        {allowProfile ? (
          <Button
            variant="outline"
            onClick={() => onChange({ kind: 'profile', label: 'My profile location' })}
          >
            My profile location
          </Button>
        ) : null}
      </div>
      <p className="text-sm text-muted-foreground">
        {busy && !value ? (
          'Finding your location to show what is nearby…'
        ) : value ? (
          <>
            Searching around <span className="font-medium text-foreground">{value.label}</span>. You
            can also click the map.
          </>
        ) : (
          'Choose where to search from.'
        )}
      </p>
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : notice ? (
        <p role="status" className="text-sm text-warning">
          {notice}
        </p>
      ) : null}
    </div>
  );
}
