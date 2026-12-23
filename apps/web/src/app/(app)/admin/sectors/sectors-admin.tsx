'use client';

import { Icon, sectorIcon } from '@/components/icon';
import { BUSINESS_KIND_LABELS, type BusinessKind, SECTOR_ICON_LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select, buttonVariants } from '@nearfeeds/ui';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Switch } from '../../../../components/switch';
import { ApiError, api } from '../../../../lib/api-client';
import type { Route } from 'next';
import Link from 'next/link';
import type { AdminSector } from '../../../../lib/types';
import { useApi } from '../../../../lib/use-api';

const KIND_LABELS: Record<AdminSector['kind'], string> = {
  job: 'Job listings',
  place: 'Business places',
  offer: 'Offers and deals',
  tour: 'Tours and trips',
  people: 'People who opt in',
  media: 'Short videos and sponsored reels',
  event: 'Events people host and join',
};

/** "Car rentals" -> "car-rentals". */
const slugFor = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50);

function NewSector({ onClose }: { onClose: () => void }) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugTouched, setSlugTouched] = useState(false);
  const [kind, setKind] = useState<BusinessKind>('place');
  const [icon, setIcon] = useState('store');
  const [description, setDescription] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const address = slugTouched ? slug : slugFor(name);

  const create = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api('/admin/sectors', {
        method: 'POST',
        body: { name, slug: address, kind, icon, description },
      });
      router.push(`/admin/sectors/${address}` as Route);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not create it. Please try again.');
      setBusy(false);
    }
  };

  return (
    <Card
      title="New sector"
      description="It starts switched off, so you can add fields and categories before opening it."
    >
      <form onSubmit={(e) => void create(e)} className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="new-sector-name" label="Name">
            <Input
              id="new-sector-name"
              placeholder="For example: Car rentals"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field id="new-sector-slug" label="Web address" hint={`/explore/${address || '...'}`}>
            <Input
              id="new-sector-slug"
              value={address}
              onChange={(e) => {
                setSlugTouched(true);
                setSlug(e.target.value.toLowerCase());
              }}
            />
          </Field>
          <Field id="new-sector-kind" label="What businesses list">
            <Select
              id="new-sector-kind"
              value={kind}
              onChange={(e) => setKind(e.target.value as BusinessKind)}
            >
              {(Object.keys(BUSINESS_KIND_LABELS) as BusinessKind[]).map((k) => (
                <option key={k} value={k}>
                  {BUSINESS_KIND_LABELS[k]}s
                </option>
              ))}
            </Select>
          </Field>
          <Field id="new-sector-icon" label="Icon">
            <Select id="new-sector-icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
              {Object.entries(SECTOR_ICON_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id="new-sector-description" label="Short description (optional)">
          <Input
            id="new-sector-description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="flex gap-2">
          <Button type="submit" disabled={busy || name.trim().length < 2 || address.length < 3}>
            Create sector
          </Button>
          <Button variant="ghost" onClick={onClose}>
            Cancel
          </Button>
        </div>
      </form>
    </Card>
  );
}

/** Switch sectors on and off for the whole platform, and open each one's settings. */
export function SectorsAdmin() {
  const sectors = useApi<AdminSector[]>('/admin/sectors');
  const [busy, setBusy] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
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
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="max-w-xl">
            <h2 className="text-lg font-semibold">Sectors</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Turn on a sector to open it to businesses and visitors. It appears under Explore, on
              the home page and in search. Open Settings to change its details, the fields its
              listings have, and its categories. Jobs is always on.
            </p>
          </div>
          {adding ? null : <Button onClick={() => setAdding(true)}>New sector</Button>}
        </div>
      </Card>
      {adding ? <NewSector onClose={() => setAdding(false)} /> : null}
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
                  <Icon name={sectorIcon(s.icon)} />
                </span>
                <div className="min-w-0 flex-1">
                  <p id={`sector-${s.slug}`} className="font-semibold">
                    {s.name}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {s.kind === 'people' || s.kind === 'media' || s.kind === 'event'
                      ? KIND_LABELS[s.kind]
                      : `${KIND_LABELS[s.kind]} · ${s.categories} categories · ${s.liveListings} live`}
                  </p>
                  {s.description ? <p className="mt-1 text-sm">{s.description}</p> : null}
                  {s.fields.length ? (
                    <p className="mt-1 text-xs text-muted-foreground">
                      Extra fields: {s.fields.map((f) => f.label).join(', ')}
                    </p>
                  ) : null}
                  {s.kind === 'people' ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Safety built in: 18+ only, areas rounded to about 1 km, chat only after both
                      say yes, block and report on every walker, and an under-18 report or three
                      reports pause a walker at once.{' '}
                      <Link href="/admin/walk" className="text-primary hover:underline">
                        Review reports
                      </Link>
                    </p>
                  ) : null}
                  {s.kind === 'event' ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Anyone can host. Events from organizers you have not verified wait for your
                      review, and the hosting fee applies once charging is on.{' '}
                      <Link
                        href={'/admin/events' as Route}
                        className="text-primary hover:underline"
                      >
                        Review events
                      </Link>
                    </p>
                  ) : null}
                  {s.kind === 'media' ? (
                    <p className="mt-2 text-xs text-muted-foreground">
                      Sponsored reels run only after you approve them. Members collect in-app points
                      (no cash value) once per ad, after 10 seconds of watching, up to 200 a day.
                      Three reports hide a reel until you review it.{' '}
                      <Link href={'/admin/earn' as Route} className="text-primary hover:underline">
                        Review ads and reports
                      </Link>
                    </p>
                  ) : null}
                </div>
                <Switch
                  checked={s.isActive}
                  disabled={busy === s.slug || s.slug === 'jobs'}
                  onChange={(next) => void toggle(s, next)}
                  aria-labelledby={`sector-${s.slug}`}
                />
              </div>
              <div className="mt-3 flex flex-wrap gap-2">
                <Link
                  href={`/admin/sectors/${s.slug}` as Route}
                  aria-label={`Settings for ${s.name}`}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  Settings
                </Link>
                {s.isBuiltIn ? null : (
                  <span className="inline-flex items-center rounded-full bg-muted px-2.5 text-xs text-muted-foreground">
                    Added by an admin
                  </span>
                )}
              </div>
              {s.kind === 'place' ? (
                <Link
                  href={`/admin/import?sector=${s.slug}` as Route}
                  className="mt-3 inline-block text-sm font-medium text-primary hover:underline"
                >
                  Import {s.name.toLowerCase()} from OpenStreetMap or a spreadsheet
                </Link>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
