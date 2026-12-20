'use client';

import { Alert, Button, Field, Input } from '@nearfeeds/ui';
import type { LocationInput } from '@nearfeeds/validation';
import { useState } from 'react';
import { devicePosition, nameArea } from '../lib/geo';
import { JobMap } from './map/job-map';
import { PlaceSearch } from './place-search';

export interface Spot {
  lat: number;
  lng: number;
  addressLine: string;
  /** "Balkot, Suryabinayak, Bhaktapur": what the area lookup found. */
  area: string;
  names: {
    municipality: string | null;
    district: string | null;
    province: string | null;
    countryCode: string | null;
  };
}

/** The location the API stores for a pin. */
export function spotInput(spot: Spot): LocationInput {
  return {
    lat: spot.lat,
    lng: spot.lng,
    source: 'map_pin',
    addressLine: spot.addressLine.trim() || undefined,
    ward: undefined,
    municipality: spot.names.municipality ?? undefined,
    district: spot.names.district ?? undefined,
    province: spot.names.province ?? undefined,
    countryCode: (spot.names.countryCode ?? undefined) as LocationInput['countryCode'],
  };
}

/**
 * Puts a pin on the exact spot customers should go to: search the town,
 * use the device's position, then tap the map to place the pin.
 */
export function SpotPicker({
  value,
  onChange,
  start,
  hint = 'Tap the map where the entrance is. Customers get directions to this pin.',
}: {
  hint?: string;
  value: Spot | null;
  onChange: (spot: Spot | null) => void;
  start?: { lat: number; lng: number } | null;
}) {
  const [center, setCenter] = useState<{ lat: number; lng: number } | null>(
    value ? { lat: value.lat, lng: value.lng } : (start ?? null),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const place = async (lat: number, lng: number) => {
    setError(null);
    setBusy(true);
    const names = await nameArea(lat, lng);
    setBusy(false);
    const area = [names.municipality, names.district].filter(Boolean).join(', ');
    onChange({
      lat,
      lng,
      addressLine: value?.addressLine ?? '',
      area,
      names: {
        municipality: names.municipality,
        district: names.district,
        province: names.province,
        countryCode: names.countryCode,
      },
    });
  };

  const locate = async () => {
    setError(null);
    setBusy(true);
    try {
      const here = await devicePosition();
      setCenter({ lat: here.lat, lng: here.lng });
      await place(here.lat, here.lng);
    } catch (e) {
      setError(`${(e as Error).message} Tap the map instead.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-3">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
        <PlaceSearch
          id="spot-place"
          label="Go to a town or area"
          showLabel
          onPick={(p) => setCenter({ lat: p.lat, lng: p.lng })}
        />
        <Button variant="outline" onClick={() => void locate()} disabled={busy}>
          {busy ? 'Locating…' : "I'm there now"}
        </Button>
      </div>
      <p className="text-sm text-muted-foreground">{hint}</p>
      <JobMap
        pins={[]}
        origin={value ? { lat: value.lat, lng: value.lng } : center}
        onPick={(p) => void place(p.lat, p.lng)}
        className="h-72"
        label="Map: tap to pin the spot"
      />
      {value ? (
        <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
          <Field
            id="spot-address"
            label="Street, building or landmark"
            hint={value.area ? `Pinned in ${value.area}.` : 'Pinned.'}
          >
            <Input
              id="spot-address"
              value={value.addressLine}
              placeholder="For example: Opposite Balkot Chowk, 2nd floor"
              onChange={(e) => onChange({ ...value, addressLine: e.target.value })}
            />
          </Field>
          <Button variant="ghost" onClick={() => onChange(null)}>
            Remove pin
          </Button>
        </div>
      ) : null}
    </div>
  );
}
