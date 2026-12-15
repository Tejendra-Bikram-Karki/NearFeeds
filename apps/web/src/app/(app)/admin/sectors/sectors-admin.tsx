'use client';

import { SECTOR_EMOJI } from '@nearfeeds/constants';
import { Alert, Card } from '@nearfeeds/ui';
import { useState } from 'react';
import { Switch } from '../../../../components/switch';
import { ApiError, api } from '../../../../lib/api-client';
import type { AdminSector } from '../../../../lib/types';
import { IMPORTABLE, PlaceImport } from './place-import';
import { useApi } from '../../../../lib/use-api';

const KIND_LABELS: Record<AdminSector['kind'], string> = {
  job: 'Job listings',
  place: 'Business places',
  offer: 'Offers and deals',
  tour: 'Tours and trips',
};

/** Switch sectors on and off for the whole platform. */
export function SectorsAdmin() {
  const sectors = useApi<AdminSector[]>('/admin/sectors');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (s: AdminSector, isActive: boolean) => {
    setBusy(s.slug);
    setError(null);
    try {
      await api(`/admin/sectors/${s.slug}`, { method: 'PATCH', body: { isActive } });
      sectors.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(null);
    }
  };

  if (sectors.error) return <Alert tone="danger">{sectors.error.message}</Alert>;
  if (!sectors.data) return <p className="text-sm text-muted-foreground">Loading...</p>;

  return (
    <div className="space-y-4">
      <Card>
        <h2 className="text-lg font-semibold">Sectors</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Turn on a sector to open it to businesses and visitors. It appears under Explore, on the
          home page and in search. Jobs is always on.
        </p>
      </Card>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <ul className="grid gap-3 md:grid-cols-2">
        {sectors.data.map((s) => (
          <li key={s.slug}>
            <Card>
              <div className="flex items-start gap-3">
                <span
                  aria-hidden
                  className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-xl"
                >
                  {SECTOR_EMOJI[s.icon ?? ''] ?? '📍'}
                </span>
                <div className="min-w-0 flex-1">
                  <p id={`sector-${s.slug}`} className="font-semibold">
                    {s.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {KIND_LABELS[s.kind]} · {s.categories} categories · {s.liveListings} live
                  </p>
                  {s.description ? <p className="mt-1 text-sm">{s.description}</p> : null}
                </div>
                <Switch
                  checked={s.isActive}
                  disabled={busy === s.slug || s.slug === 'jobs'}
                  onChange={(next) => void toggle(s, next)}
                  aria-labelledby={`sector-${s.slug}`}
                />
              </div>
              {IMPORTABLE.includes(s.slug) ? (
                <PlaceImport slug={s.slug} name={s.name} onDone={sectors.reload} />
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
