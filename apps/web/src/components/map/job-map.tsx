'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { GeoJSONSource, Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { useEffect, useRef, useState } from 'react';

/** Raster tiles. OpenStreetMap's own tiles are fine for development only; set a provider for production. */
const TILE_URL =
  process.env['NEXT_PUBLIC_MAP_TILE_URL'] ?? 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
const ATTRIBUTION =
  process.env['NEXT_PUBLIC_MAP_ATTRIBUTION'] ??
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors';

const STYLE: StyleSpecification = {
  version: 8,
  sources: {
    base: {
      type: 'raster',
      tiles: [TILE_URL],
      tileSize: 256,
      attribution: ATTRIBUTION,
      maxzoom: 19,
    },
  },
  layers: [{ id: 'base', type: 'raster', source: 'base' }],
};

export interface MapPin {
  id: string;
  lat: number;
  lng: number;
  title: string;
  subtitle?: string;
  href?: string;
}

/** A polygon approximating a circle of `km` around a point (for the search radius). */
function circle(lat: number, lng: number, km: number, steps = 64) {
  const coords: [number, number][] = [];
  const dLat = km / 110.574;
  const dLng = km / (111.32 * Math.cos((lat * Math.PI) / 180));
  for (let i = 0; i <= steps; i += 1) {
    const t = (i / steps) * 2 * Math.PI;
    coords.push([lng + dLng * Math.cos(t), lat + dLat * Math.sin(t)]);
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [coords] },
  };
}

const escape = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * MapLibre map with job pins, the search origin and its radius. Clicking the
 * map (when `onPick` is set) moves the origin.
 */
export function JobMap({
  pins,
  origin,
  radiusKm,
  onPick,
  className = 'h-96',
  label = 'Map of jobs',
  linkLabel = 'View job',
  fitPins = false,
}: {
  pins: MapPin[];
  origin?: { lat: number; lng: number } | null;
  radiusKm?: number;
  onPick?: (point: { lat: number; lng: number }) => void;
  className?: string;
  label?: string;
  /** Text of the link in a pin's popup. */
  linkLabel?: string;
  /** Without an origin, zoom to show every pin. */
  fitPins?: boolean;
}) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MapLibreMap | null>(null);
  const markers = useRef<{ remove: () => void }[]>([]);
  const onPickRef = useRef(onPick);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  /** Map tiles stopped loading: usually no internet, sometimes the tile server. */
  const [tilesDown, setTilesDown] = useState<'offline' | 'unavailable' | null>(null);

  useEffect(() => {
    onPickRef.current = onPick;
  }, [onPick]);

  // Coming back online: draw the missing tiles again.
  useEffect(() => {
    const online = () => {
      setTilesDown(null);
      map.current?.triggerRepaint();
      const source = map.current?.getSource('base') as { reload?: () => void } | undefined;
      source?.reload?.();
    };
    const offline = () => setTilesDown('offline');
    window.addEventListener('online', online);
    window.addEventListener('offline', offline);
    return () => {
      window.removeEventListener('online', online);
      window.removeEventListener('offline', offline);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    void import('maplibre-gl')
      .then(({ Map, NavigationControl, getVersion, setWorkerUrl }) => {
        if (cancelled || !container.current) return;
        // Served from public/ (see scripts/copy-map-worker.mjs): bundlers move MapLibre's
        // module, so it cannot find the worker next to itself.
        setWorkerUrl(`/vendor/maplibre-gl-worker.mjs?v=${getVersion()}`);
        const m = new Map({
          container: container.current,
          style: STYLE,
          center: [85.324, 27.7172],
          zoom: 11,
          attributionControl: { compact: true },
        });
        m.addControl(new NavigationControl({ showCompass: false }), 'top-right');
        // Without a listener MapLibre logs every failed tile as a console error (which the
        // dev overlay shows as a crash). Show a calm note on the map instead.
        m.on('error', () => setTilesDown(navigator.onLine === false ? 'offline' : 'unavailable'));
        m.on('data', (e) => {
          if (e.dataType === 'source' && 'tile' in e && e.tile) setTilesDown(null);
        });
        m.on('click', (e) => onPickRef.current?.({ lat: e.lngLat.lat, lng: e.lngLat.lng }));
        m.on('load', () => {
          m.addSource('radius', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: [] },
          });
          m.addLayer({
            id: 'radius-fill',
            type: 'fill',
            source: 'radius',
            paint: { 'fill-color': '#6629fa', 'fill-opacity': 0.08 },
          });
          m.addLayer({
            id: 'radius-line',
            type: 'line',
            source: 'radius',
            paint: { 'line-color': '#6629fa', 'line-width': 1.5 },
          });
          setReady(true);
        });
        map.current = m;
      })
      .catch(() => setFailed(true));
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Origin and radius
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    const source = m.getSource('radius') as GeoJSONSource | undefined;
    if (origin && radiusKm) {
      source?.setData({
        type: 'FeatureCollection',
        features: [circle(origin.lat, origin.lng, radiusKm)],
      });
      const dLat = radiusKm / 110.574;
      const dLng = radiusKm / (111.32 * Math.cos((origin.lat * Math.PI) / 180));
      m.fitBounds(
        [
          [origin.lng - dLng, origin.lat - dLat],
          [origin.lng + dLng, origin.lat + dLat],
        ],
        { padding: 24, duration: 0 },
      );
    } else if (origin) {
      m.jumpTo({ center: [origin.lng, origin.lat], zoom: 14 });
    }
  }, [ready, origin, radiusKm]);

  // Pins
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    let cancelled = false;
    void import('maplibre-gl').then(({ Marker, Popup }) => {
      if (cancelled) return;
      for (const marker of markers.current) marker.remove();
      markers.current = pins.map((p) => {
        const html = `<strong>${escape(p.title)}</strong>${p.subtitle ? `<br/>${escape(p.subtitle)}` : ''}${
          p.href ? `<br/><a href="${escape(p.href)}">${escape(linkLabel)}</a>` : ''
        }`;
        return new Marker({ color: '#6629fa' })
          .setLngLat([p.lng, p.lat])
          .setPopup(new Popup({ offset: 24 }).setHTML(html))
          .addTo(m);
      });
      if (origin) {
        markers.current.push(
          new Marker({ color: '#f59e0b' }).setLngLat([origin.lng, origin.lat]).addTo(m),
        );
      } else if (fitPins && pins.length) {
        // No search point yet: show every pin.
        const lngs = pins.map((p) => p.lng);
        const lats = pins.map((p) => p.lat);
        m.fitBounds(
          [
            [Math.min(...lngs), Math.min(...lats)],
            [Math.max(...lngs), Math.max(...lats)],
          ],
          { padding: 48, maxZoom: 15, duration: 0 },
        );
      }
    });
    return () => {
      cancelled = true;
    };
  }, [ready, pins, origin, fitPins, linkLabel]);

  if (failed) {
    return (
      <div
        className={`flex items-center justify-center rounded-lg border border-border bg-muted text-sm ${className}`}
      >
        {navigator.onLine === false
          ? 'No internet connection, so the map cannot load. The list still works.'
          : 'The map could not load. The list still works.'}
      </div>
    );
  }
  return (
    <div className={`relative overflow-hidden rounded-lg border border-border ${className}`}>
      <div ref={container} role="region" aria-label={label} className="size-full" />
      {tilesDown ? (
        <p
          role="status"
          className="pointer-events-none absolute inset-x-3 bottom-3 rounded-md bg-surface/95 px-3 py-2 text-center text-xs text-muted-foreground shadow-sm"
        >
          {tilesDown === 'offline'
            ? 'No internet connection. The map will fill in when you are back online.'
            : 'Some map tiles could not load. Pins and results still work.'}
        </p>
      ) : null}
    </div>
  );
}
