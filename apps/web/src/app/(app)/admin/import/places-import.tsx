'use client';

import { SECTOR_EMOJI } from '@nearfeeds/constants';
import { Alert, Button, Card, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useMemo, useState } from 'react';
import { JobMap } from '../../../../components/map/job-map';
import { type Origin, PlacePicker } from '../../../../components/place-picker';
import { ApiError, api } from '../../../../lib/api-client';
import { PLACE_CSV_TEMPLATE, type PlaceRow, placesFromCsv } from '../../../../lib/place-csv';
import type { AdminSector } from '../../../../lib/types';
import { useApi } from '../../../../lib/use-api';

/** Sectors the API can fill from OpenStreetMap (see PlaceImportService). */
const OSM_SECTORS = ['restaurants', 'stays', 'shops', 'services', 'education'];
/** Rows per request, to stay well under the API's body size limit. */
const BATCH = 100;

interface Result {
  found: number;
  created: number;
  updated: number;
  skipped: number;
}
type Status =
  | { state: 'waiting' }
  | { state: 'running' }
  | { state: 'done'; result: Result }
  | { state: 'failed'; message: string };

const errorText = (e: unknown) =>
  e instanceof ApiError ? e.message : 'The import failed. Try again.';

function StatusLine({ name, icon, status }: { name: string; icon: string; status: Status }) {
  return (
    <li className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2 text-sm">
      <span className="flex items-center gap-2 font-medium">
        <span aria-hidden>{icon}</span>
        {name}
      </span>
      <span
        className={cn(
          'text-right',
          status.state === 'failed' && 'text-danger',
          status.state === 'done' && 'text-success',
          (status.state === 'waiting' || status.state === 'running') && 'text-muted-foreground',
        )}
      >
        {status.state === 'waiting'
          ? 'Waiting'
          : status.state === 'running'
            ? 'Importing...'
            : status.state === 'failed'
              ? status.message
              : `Found ${status.result.found}: ${status.result.created} added, ${status.result.updated} refreshed, ${status.result.skipped} skipped`}
      </span>
    </li>
  );
}

/**
 * One place for platform admins to fill Explore with real businesses: pick an
 * area once and pull restaurants, stays, shops, services and schools from
 * OpenStreetMap together, or upload a spreadsheet for any places sector.
 */
export function PlacesImport() {
  const sectors = useApi<AdminSector[]>('/admin/sectors');
  const wanted = useSearchParams().get('sector');
  const placeSectors = useMemo(
    () => (sectors.data ?? []).filter((s) => s.kind === 'place'),
    [sectors.data],
  );
  const osm = placeSectors.filter((s) => OSM_SECTORS.includes(s.slug));

  // OpenStreetMap
  const [origin, setOrigin] = useState<Origin | null>(null);
  const [radiusKm, setRadiusKm] = useState(3);
  const [limit, setLimit] = useState(150);
  const [picked, setPicked] = useState<Set<string> | null>(null);
  const chosen =
    picked ?? new Set(wanted && OSM_SECTORS.includes(wanted) ? [wanted] : ['restaurants', 'stays']);
  const [runs, setRuns] = useState<Record<string, Status>>({});
  const [running, setRunning] = useState(false);

  const point = origin?.kind === 'point' ? origin : null;
  const toggle = (slug: string) => {
    const next = new Set(chosen);
    if (next.has(slug)) next.delete(slug);
    else next.add(slug);
    setPicked(next);
  };

  async function runOsm() {
    if (!point) return;
    const order = osm.filter((s) => chosen.has(s.slug)).map((s) => s.slug);
    setRunning(true);
    setRuns(Object.fromEntries(order.map((s) => [s, { state: 'waiting' } as Status])));
    // One sector at a time: the public OpenStreetMap servers refuse bursts.
    for (const slug of order) {
      setRuns((r) => ({ ...r, [slug]: { state: 'running' } }));
      try {
        const res = await api<{ data: Result }>(`/admin/sectors/${slug}/import`, {
          body: { lat: point.lat, lng: point.lng, radiusKm, limit },
        });
        setRuns((r) => ({ ...r, [slug]: { state: 'done', result: res.data } }));
      } catch (e) {
        setRuns((r) => ({ ...r, [slug]: { state: 'failed', message: errorText(e) } }));
      }
    }
    setRunning(false);
    sectors.reload();
  }

  // Spreadsheet
  const [csvSector, setCsvSector] = useState<string | null>(null);
  const sheetSector =
    csvSector ??
    (wanted && placeSectors.some((s) => s.slug === wanted) ? wanted : placeSectors[0]?.slug) ??
    '';
  const [text, setText] = useState('');
  const [fileName, setFileName] = useState<string | null>(null);
  const parsed = useMemo(() => (text.trim() ? placesFromCsv(text) : null), [text]);
  const [sheet, setSheet] = useState<Status | null>(null);

  async function runSheet(rows: PlaceRow[]) {
    setSheet({ state: 'running' });
    const total: Result = { found: 0, created: 0, updated: 0, skipped: 0 };
    try {
      for (let i = 0; i < rows.length; i += BATCH) {
        const res = await api<{ data: Result }>(`/admin/sectors/${sheetSector}/import-rows`, {
          body: { rows: rows.slice(i, i + BATCH) },
        });
        for (const k of ['found', 'created', 'updated', 'skipped'] as const)
          total[k] += res.data[k];
      }
      setSheet({ state: 'done', result: total });
    } catch (e) {
      setSheet({
        state: 'failed',
        message: `${errorText(e)}${total.found ? ` (${total.found} rows went in before this)` : ''}`,
      });
    }
    sectors.reload();
  }

  const templateHref = `data:text/csv;charset=utf-8,${encodeURIComponent(PLACE_CSV_TEMPLATE)}`;
  const off = placeSectors.filter(
    (s) => !s.isActive && (chosen.has(s.slug) || s.slug === sheetSector),
  );

  if (sectors.error) return <Alert tone="danger">{sectors.error.message}</Alert>;
  if (!sectors.data) return <p className="text-sm text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Import nearby businesses</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted-foreground">
          Fill Explore with real places in a few clicks. Imported places go live at once under the
          NearFeeds Directory, and running an import again refreshes them instead of adding copies.
          Owners can later post their own listing.
        </p>
      </div>
      {off.length ? (
        <Alert tone="warning">
          {off.map((s) => s.name).join(', ')} {off.length > 1 ? 'are' : 'is'} switched off, so
          imported places stay hidden until you turn {off.length > 1 ? 'them' : 'it'} on in{' '}
          <Link href={'/admin/sectors' as Route} className="font-medium underline">
            Sectors
          </Link>
          .
        </Alert>
      ) : null}

      <Card className="space-y-4 p-5">
        <div>
          <h3 className="font-semibold">From OpenStreetMap</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Search a town, use your location or click the map to choose the centre, then pick what
            to bring in. Data © OpenStreetMap contributors (ODbL), credited on every place.
          </p>
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <div className="space-y-4">
            <PlacePicker value={origin} onChange={setOrigin} allowProfile={false} />
            <fieldset>
              <legend className="text-sm font-medium">What to import</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {osm.map((s) => (
                  <label
                    key={s.slug}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1.5 text-sm transition',
                      chosen.has(s.slug)
                        ? 'border-primary bg-primary-soft text-primary'
                        : 'border-border hover:border-primary/40',
                    )}
                  >
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={chosen.has(s.slug)}
                      onChange={() => toggle(s.slug)}
                    />
                    <span aria-hidden>{SECTOR_EMOJI[s.icon ?? ''] ?? '📍'}</span>
                    {s.name}
                    <span className="text-xs text-muted-foreground">{s.liveListings} live</span>
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="flex flex-wrap items-center gap-2">
              <label htmlFor="import-radius" className="sr-only">
                Area
              </label>
              <select
                id="import-radius"
                value={radiusKm}
                onChange={(e) => setRadiusKm(Number(e.target.value))}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                {[1, 2, 3, 5, 10].map((r) => (
                  <option key={r} value={r}>
                    Within {r} km
                  </option>
                ))}
              </select>
              <label htmlFor="import-limit" className="sr-only">
                Most places per sector
              </label>
              <select
                id="import-limit"
                value={limit}
                onChange={(e) => setLimit(Number(e.target.value))}
                className="h-10 rounded-md border border-input bg-background px-3 text-sm"
              >
                {[50, 150, 300].map((n) => (
                  <option key={n} value={n}>
                    Up to {n} each
                  </option>
                ))}
              </select>
              <Button
                disabled={running || !point || chosen.size === 0}
                onClick={() => void runOsm()}
              >
                {running ? 'Importing...' : 'Import places'}
              </Button>
            </div>
            {!point ? (
              <p className="text-xs text-muted-foreground">Choose a centre to start.</p>
            ) : (
              <p className="text-xs text-muted-foreground">
                Centre: {point.label}. Busy servers? Try a smaller area or fewer sectors.
              </p>
            )}
            {Object.keys(runs).length ? (
              <ul className="space-y-2" aria-live="polite">
                {Object.entries(runs).map(([slug, status]) => {
                  const s = osm.find((x) => x.slug === slug);
                  return (
                    <StatusLine
                      key={slug}
                      name={s?.name ?? slug}
                      icon={SECTOR_EMOJI[s?.icon ?? ''] ?? '📍'}
                      status={status}
                    />
                  );
                })}
              </ul>
            ) : null}
          </div>
          <JobMap
            pins={[]}
            origin={point}
            radiusKm={point ? radiusKm : undefined}
            onPick={(p) =>
              setOrigin({
                kind: 'point',
                ...p,
                label: `${p.lat.toFixed(4)}, ${p.lng.toFixed(4)} (picked on the map)`,
              })
            }
            className="h-80 rounded-xl"
            label="Map: click to choose where to import around"
          />
        </div>
      </Card>

      <Card className="space-y-4 p-5">
        <div>
          <h3 className="font-semibold">From a spreadsheet</h3>
          <p className="mt-1 text-sm text-muted-foreground">
            Have a list of hotels, shops or clinics? Save it as CSV with at least{' '}
            <strong>name</strong>, <strong>lat</strong> and <strong>lng</strong> columns. Optional:
            category, address, city, phone, website, hours, description and features (separated by
            ;).{' '}
            <a
              href={templateHref}
              download="nearfeeds-places.csv"
              className="font-medium text-primary underline"
            >
              Download a template
            </a>
            .
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label htmlFor="sheet-sector" className="text-sm font-medium">
            Add to
          </label>
          <select
            id="sheet-sector"
            value={sheetSector}
            onChange={(e) => setCsvSector(e.target.value)}
            className="h-10 rounded-md border border-input bg-background px-3 text-sm"
          >
            {placeSectors.map((s) => (
              <option key={s.slug} value={s.slug}>
                {s.name}
                {s.isActive ? '' : ' (off)'}
              </option>
            ))}
          </select>
          <label className="inline-flex h-10 cursor-pointer items-center rounded-md border border-input px-4 text-sm font-medium hover:bg-muted">
            {fileName ?? 'Choose a CSV file'}
            <input
              type="file"
              accept=".csv,text/csv,text/plain"
              className="sr-only"
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                setFileName(file.name);
                setSheet(null);
                setText(await file.text());
              }}
            />
          </label>
        </div>
        <div>
          <label htmlFor="sheet-text" className="text-sm font-medium">
            Or paste the rows
          </label>
          <textarea
            id="sheet-text"
            rows={5}
            value={text}
            onChange={(e) => {
              setText(e.target.value);
              setFileName(null);
              setSheet(null);
            }}
            placeholder={PLACE_CSV_TEMPLATE}
            className="mt-1 w-full rounded-md border border-input bg-background p-3 font-mono text-xs"
          />
        </div>
        {parsed ? (
          <div className="space-y-2 text-sm">
            <p>
              <strong>{parsed.rows.length}</strong> {parsed.rows.length === 1 ? 'place' : 'places'}{' '}
              ready
              {parsed.problems.length
                ? `, ${parsed.problems.length} ${parsed.problems.length === 1 ? 'row needs' : 'rows need'} fixing`
                : ''}
              .
            </p>
            {parsed.rows.length ? (
              <ul className="divide-y divide-border rounded-lg border border-border">
                {parsed.rows.slice(0, 5).map((r, i) => (
                  <li key={i} className="flex justify-between gap-3 px-3 py-2">
                    <span className="font-medium">{r.name}</span>
                    <span className="text-muted-foreground">
                      {[r.category, r.city, `${r.lat.toFixed(4)}, ${r.lng.toFixed(4)}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </span>
                  </li>
                ))}
                {parsed.rows.length > 5 ? (
                  <li className="px-3 py-2 text-muted-foreground">
                    and {parsed.rows.length - 5} more
                  </li>
                ) : null}
              </ul>
            ) : null}
            {parsed.problems.length ? (
              <ul className="list-inside list-disc text-danger">
                {parsed.problems.slice(0, 6).map((p) => (
                  <li key={p}>{p}</li>
                ))}
              </ul>
            ) : null}
            <Button
              disabled={!parsed.rows.length || sheet?.state === 'running' || !sheetSector}
              onClick={() => void runSheet(parsed.rows)}
            >
              {sheet?.state === 'running'
                ? 'Importing...'
                : `Import ${parsed.rows.length} ${parsed.rows.length === 1 ? 'place' : 'places'}`}
            </Button>
          </div>
        ) : null}
        {sheet && sheet.state !== 'running' && sheet.state !== 'waiting' ? (
          <ul aria-live="polite">
            <StatusLine
              name={placeSectors.find((s) => s.slug === sheetSector)?.name ?? sheetSector}
              icon="📄"
              status={sheet}
            />
          </ul>
        ) : null}
      </Card>
    </div>
  );
}
