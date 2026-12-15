'use client';

import { countryOptions } from '@nearfeeds/constants';
import { Alert, Button, Field, Input, Select } from '@nearfeeds/ui';
import type { LocationInput } from '@nearfeeds/validation';
import { useEffect, useMemo, useState } from 'react';
import { browserCountry, devicePosition, nameArea, placeLabel } from '../lib/geo';
import type { Place } from '../lib/types';
import { PlaceSearch } from './place-search';

type Draft = {
  place: Place | null;
  gps: { lat: number; lng: number; accuracyM: number } | null;
  addressLine: string;
  ward: string;
  municipality: string;
  district: string;
  province: string;
  countryCode: string;
};

/**
 * Picks a location anywhere in the world: search a city or town, or, with
 * permission, use the device's position. Address parts are generic (city,
 * district or county, state or province, postcode) so they fit every country.
 * Coordinates go to the API once and are never shown back.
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
  const [draft, setDraft] = useState<Draft>(() => ({
    place: null,
    gps: null,
    addressLine: '',
    ward: '',
    municipality: '',
    district: '',
    province: '',
    countryCode: '',
  }));
  // The browser's country is a good first guess; known only after hydration.
  useEffect(() => {
    const guess = browserCountry();
    if (guess)
      queueMicrotask(() => setDraft((d) => (d.countryCode ? d : { ...d, countryCode: guess })));
  }, []);
  const [error, setError] = useState<string | null>(null);
  const [locating, setLocating] = useState(false);
  const countries = useMemo(() => countryOptions(), []);
  const set = (patch: Partial<Draft>) => setDraft((d) => ({ ...d, ...patch }));

  const choosePlace = (place: Place) => {
    setError(null);
    set({
      place,
      gps: null,
      municipality: place.name,
      district: place.district ?? '',
      province: place.province ?? '',
      ...(place.countryCode ? { countryCode: place.countryCode } : {}),
    });
  };

  const locateMe = async () => {
    setError(null);
    setLocating(true);
    try {
      const gps = await devicePosition();
      const names = await nameArea(gps.lat, gps.lng);
      setDraft((d) => ({
        ...d,
        place: null,
        gps,
        municipality: names.municipality ?? d.municipality,
        district: names.district ?? d.district,
        province: names.province ?? d.province,
        countryCode: names.countryCode ?? d.countryCode,
      }));
    } catch (err) {
      setError(`${(err as Error).message} Search for the nearest town instead.`);
    } finally {
      setLocating(false);
    }
  };

  const submit = () => {
    const point = draft.gps ?? draft.place;
    if (!point) {
      setError('Search for a town or use your current location.');
      return;
    }
    if (!draft.countryCode) {
      setError('Choose the country.');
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
      countryCode: draft.countryCode as LocationInput['countryCode'],
    });
  };

  return (
    <div className="space-y-4">
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-[1fr_auto] sm:items-end">
        <PlaceSearch id={`${idPrefix}-place`} label="City or town" showLabel onPick={choosePlace} />
        {allowGps ? (
          <Button variant="outline" onClick={() => void locateMe()} disabled={locating}>
            {locating ? 'Locating…' : 'Use my current location'}
          </Button>
        ) : null}
      </div>
      {draft.place ? (
        <p className="text-sm text-success">Chosen: {placeLabel(draft.place)}</p>
      ) : null}
      {draft.gps ? (
        <p className="text-sm text-success">
          Got your location (accurate to about {draft.gps.accuracyM} m). Check the area names below.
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
        <Field id={`${idPrefix}-ward`} label="Ward, area or postcode (optional)">
          <Input
            id={`${idPrefix}-ward`}
            value={draft.ward}
            maxLength={20}
            onChange={(e) => set({ ward: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-municipality`} label="City or municipality">
          <Input
            id={`${idPrefix}-municipality`}
            value={draft.municipality}
            onChange={(e) => set({ municipality: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-district`} label="District or county">
          <Input
            id={`${idPrefix}-district`}
            value={draft.district}
            onChange={(e) => set({ district: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-province`} label="State, province or region">
          <Input
            id={`${idPrefix}-province`}
            value={draft.province}
            onChange={(e) => set({ province: e.target.value })}
          />
        </Field>
        <Field id={`${idPrefix}-country`} label="Country">
          <Select
            id={`${idPrefix}-country`}
            value={draft.countryCode}
            onChange={(e) => set({ countryCode: e.target.value })}
          >
            <option value="">Choose…</option>
            {countries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <Button onClick={submit} disabled={pending}>
        {submitLabel}
      </Button>
    </div>
  );
}
