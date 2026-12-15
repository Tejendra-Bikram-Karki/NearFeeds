'use client';

import { Button, Input } from '@nearfeeds/ui';
import { useEffect, useId, useState } from 'react';
import { api } from '../lib/api-client';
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
}: {
  value: Origin | null;
  onChange: (origin: Origin) => void;
  allowProfile: boolean;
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

  const choose = (text: string) => {
    const place = results.find((p) => `${p.name}, ${p.district}` === text);
    if (place) {
      onChange({
        kind: 'point',
        lat: place.lat,
        lng: place.lng,
        label: `${place.name}, ${place.district}`,
      });
      setQuery('');
    }
  };

  const useDevice = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('This browser cannot share its location. Search for a place instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        onChange({
          kind: 'point',
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          label: 'Your current location',
        }),
      () => setError('Location permission was not given. Search for a place instead.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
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
            if (e.key === 'Enter' && results[0]) {
              e.preventDefault();
              choose(`${results[0].name}, ${results[0].district}`);
            }
          }}
        />
        <datalist id={listId}>
          {(query.trim().length >= 2 ? results : []).map((p) => (
            <option key={p.id} value={`${p.name}, ${p.district}`} />
          ))}
        </datalist>
        <Button variant="outline" onClick={useDevice}>
          Use my location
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
        {value ? (
          <>
            Searching around <span className="font-medium text-foreground">{value.label}</span>. You
            can also click the map.
          </>
        ) : (
          'Choose where to search from.'
        )}
      </p>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
    </div>
  );
}
