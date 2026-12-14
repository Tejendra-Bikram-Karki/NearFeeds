'use client';

import { Alert, Button, Field, Input, Select } from '@nearfeeds/ui';
import type { LocationInput } from '@nearfeeds/validation';
import { useState } from 'react';
import { NEPAL_PLACES } from '../lib/places';

type Draft = {
  placeId: string;
  gps: { lat: number; lng: number; accuracyM: number } | null;
  addressLine: string;
  ward: string;
  municipality: string;
  district: string;
  province: string;
};

const EMPTY: Draft = {
  placeId: '',
  gps: null,
  addressLine: '',
  ward: '',
  municipality: '',
  district: '',
  province: '',
};

/**
 * Picks a location from a town list or, with permission, the device's
 * position. Coordinates go to the API once and are never shown back.
 */
export function LocationPicker({
  idPrefix,
  submitLabel,
  onSubmit,
  pending,
  allowGps = true,
}: {
  idPrefix: string;
  submitLabel: string;
  onSubmit: (location: LocationInput) => void | Promise<void>;
  pending?: boolean;
  allowGps?: boolean;
}) {
  const [draft, setDraft] = useState<Draft>(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const choosePlace = (placeId: string) => {
    const place = NEPAL_PLACES.find((p) => p.id === placeId);
    set({
      placeId,
      gps: null,
      ...(place
        ? { municipality: place.name, district: place.district, province: place.province }
        : {}),
    });
  };

  const useDevice = () => {
    setError(null);
    if (!navigator.geolocation) {
      setError('This browser cannot share its location. Choose the nearest town instead.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        set({
          placeId: '',
          gps: {
            lat: pos.coords.latitude,
            lng: pos.coords.longitude,
            accuracyM: Math.round(pos.coords.accuracy),
          },
        }),
      () => setError('Location permission was not given. Choose the nearest town instead.'),
      { enableHighAccuracy: true, timeout: 10_000 },
    );
  };

  const submit = () => {
    const place = NEPAL_PLACES.find((p) => p.id === draft.placeId);
    const point = draft.gps ?? (place ? { lat: place.lat, lng: place.lng } : null);
    if (!point) {
      setError('Choose a town or use your current location.');
      return;
    }
    setError(null);
    void onSubmit({
      lat: point.lat,
      lng: point.lng,
      source: draft.gps ? 'gps_consented' : 'manual',
      ...(draft.gps ? { accuracyM: draft.gps.accuracyM } : {}),
      addressLine: draft.addressLine || undefined,
      ward: draft.ward || undefined,
      municipality: draft.municipality || undefined,
      district: draft.district || undefined,
      province: draft.province || undefined,
    });
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <Field id={`${idPrefix}-place`} label="Nearest town or city">
          <Select
            id={`${idPrefix}-place`}
            value={draft.placeId}
            onChange={(e) => choosePlace(e.target.value)}
          >
            <option value="">{draft.gps ? 'Using your current location' : 'Choose...'}</option>
            {NEPAL_PLACES.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name} ({p.district})
              </option>
            ))}
          </Select>
        </Field>
        {allowGps ? (
          <Button variant="outline" onClick={useDevice}>
            Use my current location
          </Button>
        ) : null}
      </div>
      {draft.gps ? (
        <p className="text-sm text-success">
          Got your location (accurate to about {draft.gps.accuracyM} m). Add the area name below.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id={`${idPrefix}-address`} label="Street or landmark (optional)">
          <Input
            id={`${idPrefix}-address`}
            value={draft.addressLine}
            onChange={(e) => set({ addressLine: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-ward`} label="Ward (optional)">
          <Input
            id={`${idPrefix}-ward`}
            value={draft.ward}
            onChange={(e) => set({ ward: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-municipality`} label="Municipality">
          <Input
            id={`${idPrefix}-municipality`}
            value={draft.municipality}
            onChange={(e) => set({ municipality: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-district`} label="District">
          <Input
            id={`${idPrefix}-district`}
            value={draft.district}
            onChange={(e) => set({ district: e.target.value })}
          />
        </Field>
      </div>
      <Button onClick={submit} disabled={pending}>
        {submitLabel}
      </Button>
    </div>
  );
}
