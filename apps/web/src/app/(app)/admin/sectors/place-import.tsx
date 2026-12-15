'use client';

import { Alert, Button } from '@nearfeeds/ui';
import { useState } from 'react';
import { type Origin, PlacePicker } from '../../../../components/place-picker';
import { ApiError, api } from '../../../../lib/api-client';

/** Sectors that can be filled from OpenStreetMap. */
export const IMPORTABLE = ['shops', 'restaurants', 'stays'];

interface Result {
  found: number;
  created: number;
  updated: number;
  skipped: number;
}

/**
 * Pulls named places around a point from OpenStreetMap into a sector. Running
 * it again refreshes the same places instead of adding copies.
 */
export function PlaceImport({
  slug,
  name,
  onDone,
}: {
  slug: string;
  name: string;
  onDone: () => void;
}) {
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [radiusKm, setRadiusKm] = useState(3);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    if (origin?.kind !== 'point') return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await api<{ data: Result }>(`/admin/sectors/${slug}/import`, {
        body: { lat: origin.lat, lng: origin.lng, radiusKm, limit: 200 },
      });
      setResult(res.data);
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'The import failed. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <details className="mt-3 rounded-lg border border-border p-3 text-sm">
      <summary className="cursor-pointer font-medium">
        Import {name.toLowerCase()} from OpenStreetMap
      </summary>
      <div className="mt-3 space-y-3">
        <p className="text-muted-foreground">
          Adds named places around a point, live at once and credited to OpenStreetMap contributors
          (ODbL). Owners can later post their own listing.
        </p>
        <PlacePicker value={origin} onChange={setOrigin} allowProfile={false} />
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor={`import-radius-${slug}`} className="sr-only">
            Area
          </label>
          <select
            id={`import-radius-${slug}`}
            value={radiusKm}
            onChange={(e) => setRadiusKm(Number(e.target.value))}
            className="h-10 rounded-md border border-input bg-background px-3"
          >
            {[1, 3, 5, 10].map((r) => (
              <option key={r} value={r}>
                Within {r} km
              </option>
            ))}
          </select>
          <Button disabled={busy || origin?.kind !== 'point'} onClick={() => void run()}>
            {busy ? 'Importing...' : 'Import places'}
          </Button>
        </div>
        {result ? (
          <Alert tone="success">
            Found {result.found}: {result.created} added, {result.updated} refreshed,{' '}
            {result.skipped} skipped.
          </Alert>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
      </div>
    </details>
  );
}
