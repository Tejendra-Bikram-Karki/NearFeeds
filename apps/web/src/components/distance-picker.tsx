'use client';

import { MIN_RADIUS_KM, RADIUS_STOPS_KM } from '@nearfeeds/constants';
import { Button, cn, Input } from '@nearfeeds/ui';
import { useState } from 'react';
import { usePlatformConfig } from '../lib/platform';

/**
 * How far to search: preset distances (5 km is the default everywhere) and a
 * Custom box for any distance up to the admin's limit.
 */
export function DistancePicker({
  value,
  onChange,
  openCustom,
  hint = 'To search around another town or city, change the place above, or click the map to search from that point.',
  stops = RADIUS_STOPS_KM,
}: {
  value: number;
  onChange: (km: number) => void;
  /** Lets a parent open the Custom box, for example from "Search farther". */
  openCustom?: { km: number; at: number } | null;
  hint?: string;
  /** Preset distances; the shared ones by default. */
  stops?: readonly number[];
}) {
  const { maxSearchRadiusKm } = usePlatformConfig();
  const [customOpen, setCustomOpen] = useState(false);
  const [customKm, setCustomKm] = useState('');
  const [seenOpen, setSeenOpen] = useState<number | null>(null);
  const isStop = stops.includes(value);

  // A parent asked to open the Custom box with a suggested distance.
  if (openCustom && openCustom.at !== seenOpen) {
    setSeenOpen(openCustom.at);
    setCustomKm(String(openCustom.km));
    setCustomOpen(true);
  }

  const chip = (active: boolean, dashed = false) =>
    cn(
      'rounded-full border px-3.5 py-1.5 text-sm font-medium transition',
      active
        ? 'border-transparent bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-md shadow-primary/30'
        : cn(dashed && 'border-dashed', 'border-border hover:border-primary/40 hover:bg-primary/5'),
    );

  return (
    <div className="space-y-2">
      <div role="group" aria-label="Distance" className="flex flex-wrap gap-2">
        {stops
          .filter((km) => km <= maxSearchRadiusKm)
          .map((km) => (
            <button
              key={km}
              type="button"
              aria-pressed={value === km && !customOpen}
              onClick={() => {
                setCustomOpen(false);
                onChange(km);
              }}
              className={chip(value === km && !customOpen)}
            >
              {km} km
            </button>
          ))}
        <button
          type="button"
          aria-pressed={customOpen || !isStop}
          aria-expanded={customOpen}
          onClick={() => {
            setCustomKm(String(isStop ? Math.min(250, maxSearchRadiusKm) : value));
            setCustomOpen(!customOpen);
          }}
          className={chip(customOpen || !isStop, true)}
        >
          {!isStop && !customOpen ? `Custom: ${value} km` : 'Custom…'}
        </button>
      </div>
      {customOpen ? (
        // Not a <form>: pickers sit inside other search forms.
        <div
          className="flex flex-wrap items-end gap-3 rounded-xl bg-primary/5 p-3"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT') {
              e.preventDefault();
              apply();
            }
          }}
        >
          <label className="grid gap-1 text-sm">
            <span className="font-medium">Custom distance (km)</span>
            <Input
              type="number"
              inputMode="numeric"
              min={MIN_RADIUS_KM}
              max={maxSearchRadiusKm}
              step={1}
              value={customKm}
              onChange={(e) => setCustomKm(e.target.value)}
              className="w-36"
            />
          </label>
          <Button type="button" size="sm" onClick={apply}>
            Search this far
          </Button>
          <p className="basis-full text-xs text-muted-foreground">
            Up to {maxSearchRadiusKm} km. {hint}
          </p>
        </div>
      ) : null}
    </div>
  );

  function apply() {
    const km = Math.round(Number(customKm));
    if (!customKm.trim() || !Number.isFinite(km) || km < MIN_RADIUS_KM) return;
    const clamped = Math.min(km, maxSearchRadiusKm);
    setCustomKm(String(clamped));
    setCustomOpen(false);
    onChange(clamped);
  }
}
