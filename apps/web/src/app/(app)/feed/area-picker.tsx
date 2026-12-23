'use client';

import { Icon } from '@/components/icon';
import { useEffect, useState } from 'react';
import { PlaceSearch } from '@/components/place-search';
import { api } from '@/lib/api-client';
import { browserTimeZone, devicePosition, nameArea, timeZoneCity } from '@/lib/geo';
import type { Place } from '@/lib/types';

/** Search box for any town or area, plus "use my location". Calls onPick with the place. */
export function AreaPicker({
  onPick,
  label = 'Change area',
  allowDevice = true,
}: {
  onPick: (p: Place) => void;
  label?: string;
  allowDevice?: boolean;
}) {
  const [status, setStatus] = useState<string | null>(null);

  const locateMe = async () => {
    setStatus('Finding you…');
    try {
      const pos = await devicePosition();
      const names = await nameArea(pos.lat, pos.lng);
      if (names.locality) {
        onPick(names.locality);
        setStatus(null);
        return;
      }
      onPick({
        id: 'device',
        name: names.municipality ?? names.district ?? 'Your location',
        district: names.district,
        province: names.province,
        countryCode: names.countryCode,
        // The feed only needs the area, so the point is rounded to about 1 km.
        lat: Math.round(pos.lat * 100) / 100,
        lng: Math.round(pos.lng * 100) / 100,
      });
      setStatus(null);
    } catch (err) {
      setStatus(`${(err as Error).message} Search for your town instead.`);
    }
  };

  return (
    <div className="space-y-1.5">
      <PlaceSearch onPick={onPick} label={label} />
      {allowDevice ? (
        <button
          type="button"
          onClick={() => void locateMe()}
          className="text-xs font-medium text-primary hover:underline"
        >
          <Icon name="map-pin" /> Use my location
        </button>
      ) : null}
      {status ? <p className="text-xs text-muted-foreground">{status}</p> : null}
    </div>
  );
}

const AREA_KEY = 'nf.feed.area';
/** Used only when neither a saved area nor the browser's time zone names a known city. */
const FALLBACK_CITY = 'Kathmandu';

/**
 * The area the feed is centred on, remembered on this device. A first visit
 * starts at the city of the browser's time zone (Asia/Tokyo -> Tokyo), so
 * nobody has to share their position to see something local.
 */
export function useFeedArea() {
  const [area, setAreaState] = useState<Place | null>(null);

  useEffect(() => {
    const saved = window.localStorage.getItem(AREA_KEY);
    if (saved) {
      try {
        const p = JSON.parse(saved) as Place;
        if (p && typeof p.id === 'string') {
          queueMicrotask(() => setAreaState(p));
          return;
        }
      } catch {
        // Fall through to the default.
      }
    }
    const find = (q: string) =>
      api<{ data: Place[] }>(`/locations/search?q=${encodeURIComponent(q)}`).then(
        (res) => res.data.find((p) => p.name.toLowerCase() === q.toLowerCase()) ?? null,
        () => null,
      );
    const city = timeZoneCity(browserTimeZone());
    void (async () => {
      const hit = (city ? await find(city) : null) ?? (await find(FALLBACK_CITY));
      if (hit) setAreaState(hit);
    })();
  }, []);

  const setArea = (p: Place) => {
    window.localStorage.setItem(AREA_KEY, JSON.stringify(p));
    setAreaState(p);
  };
  return [area, setArea] as const;
}
