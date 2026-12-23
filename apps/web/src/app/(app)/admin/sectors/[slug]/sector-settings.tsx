'use client';

import { Icon, sectorIcon } from '@/components/icon';
import {
  BUSINESS_KIND_LABELS,
  SECTOR_ICON_LABELS,
  SECTOR_FIELD_RULES,
  SECTOR_FIELD_TYPES,
  SECTOR_FIELD_TYPE_LABELS,
  type BusinessKind,
  type SectorField,
  type SectorFieldType,
  isBusinessKind,
  CHOICE_FIELD_TYPES,
} from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { Switch } from '../../../../../components/switch';
import { ApiError, api } from '../../../../../lib/api-client';
import type { AdminSectorDetail } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useAdminOverview } from '../../admin-shell';

const message = (e: unknown) =>
  e instanceof ApiError ? e.message : 'Could not save. Please try again.';

/** Everything a platform admin can change about one sector. */
export function SectorSettings({ slug }: { slug: string }) {
  const sector = useApi<AdminSectorDetail>(`/admin/sectors/${slug}`);
  const { reload: reloadOverview } = useAdminOverview();

  if (sector.error) {
    return (
      <div className="space-y-3">
        <BackLink />
        <Alert tone="danger">{sector.error.message}</Alert>
      </div>
    );
  }
  if (!sector.data) return <p className="text-sm text-muted-foreground">Loading...</p>;
  const s = sector.data;
  const business = isBusinessKind(s.kind);
  const refresh = () => {
    sector.reload();
    reloadOverview();
  };

  return (
    <div className="space-y-5">
      <BackLink />
      <div className="flex items-center gap-3">
        <span
          aria-hidden
          className="flex size-12 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-2xl"
        >
          <Icon name={sectorIcon(s.icon)} />
        </span>
        <div className="min-w-0">
          <h2 className="truncate text-xl font-semibold">{s.name}</h2>
          <p className="text-sm text-muted-foreground">
            {s.isActive ? 'Open' : 'Switched off'} · {s.liveListings} live of {s.totalListings}{' '}
            listings
            {s.isActive ? (
              <>
                {' · '}
                <Link
                  href={(s.slug === 'jobs' ? '/jobs' : `/explore/${s.slug}`) as Route}
                  className="text-primary hover:underline"
                >
                  View public page
                </Link>
              </>
            ) : null}
          </p>
        </div>
      </div>
      <DetailsCard key={`${s.slug}-details`} sector={s} onSaved={refresh} />
      {business || s.slug === 'jobs' ? (
        <FieldsCard key={`${s.slug}-fields`} sector={s} onSaved={refresh} />
      ) : null}
      {s.kind !== 'people' && s.kind !== 'media' && s.kind !== 'event' ? (
        <CategoriesCard sector={s} onSaved={refresh} />
      ) : null}
      {!s.isBuiltIn ? <DeleteCard sector={s} onDeleted={reloadOverview} /> : null}
    </div>
  );
}

function BackLink() {
  return (
    <Link
      href={'/admin/sectors' as Route}
      className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
    >
      <span aria-hidden>←</span> All sectors
    </Link>
  );
}

function DetailsCard({ sector, onSaved }: { sector: AdminSectorDetail; onSaved: () => void }) {
  const [name, setName] = useState(sector.name);
  const [description, setDescription] = useState(sector.description ?? '');
  const [icon, setIcon] = useState(sector.icon ?? 'store');
  const [sortOrder, setSortOrder] = useState(String(sector.sortOrder));
  const [kind, setKind] = useState(sector.kind);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const business = isBusinessKind(sector.kind);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setStatus(null);
    try {
      await api(`/admin/sectors/${sector.slug}`, {
        method: 'PATCH',
        body: {
          name,
          description,
          icon,
          sortOrder,
          ...(business && kind !== sector.kind ? { kind } : {}),
        },
      });
      setStatus({ ok: true, text: 'Saved.' });
      onSaved();
    } catch (err) {
      setStatus({ ok: false, text: message(err) });
    } finally {
      setBusy(false);
    }
  };

  const toggle = async (isActive: boolean) => {
    setStatus(null);
    try {
      await api(`/admin/sectors/${sector.slug}`, { method: 'PATCH', body: { isActive } });
      onSaved();
    } catch (err) {
      setStatus({ ok: false, text: message(err) });
    }
  };

  return (
    <Card
      title="Details"
      description="How the sector appears under Explore, in search and on cards."
    >
      <form onSubmit={(e) => void save(e)} className="space-y-4">
        <div className="flex items-center justify-between gap-3 rounded-xl border border-border p-3">
          <div>
            <p id="sector-open" className="text-sm font-medium">
              Open to everyone
            </p>
            <p className="text-xs text-muted-foreground">
              {sector.slug === 'jobs'
                ? 'Jobs is always on.'
                : 'When off, the sector and its listings are hidden.'}
            </p>
          </div>
          <Switch
            checked={sector.isActive}
            disabled={sector.slug === 'jobs'}
            onChange={(next) => void toggle(next)}
            aria-labelledby="sector-open"
          />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sector-name" label="Name">
            <Input id="sector-name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field id="sector-icon" label="Icon">
            <Select id="sector-icon" value={icon} onChange={(e) => setIcon(e.target.value)}>
              {Object.entries(SECTOR_ICON_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <Field id="sector-description" label="Short description" hint="Shown on the Explore card.">
          <Textarea
            id="sector-description"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="sector-order" label="Order" hint="Lower numbers come first.">
            <Input
              id="sector-order"
              inputMode="numeric"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
          </Field>
          {business ? (
            <Field
              id="sector-kind"
              label="What businesses list"
              hint={
                sector.totalListings
                  ? 'Fixed once the sector has listings.'
                  : 'Decides the built-in fields: offers have dates and discounts, tours have departures.'
              }
            >
              <Select
                id="sector-kind"
                value={kind}
                disabled={sector.totalListings > 0}
                onChange={(e) => setKind(e.target.value as BusinessKind)}
              >
                {(Object.keys(BUSINESS_KIND_LABELS) as BusinessKind[]).map((k) => (
                  <option key={k} value={k}>
                    {BUSINESS_KIND_LABELS[k]}s
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
        </div>
        <div className="flex items-center gap-3">
          <Button type="submit" disabled={busy}>
            Save details
          </Button>
          {status ? (
            <p role="status" className={status.ok ? 'text-sm text-success' : 'text-sm text-danger'}>
              {status.text}
            </p>
          ) : null}
        </div>
      </form>
    </Card>
  );
}

type FieldRow = Omit<SectorField, 'options' | 'help'> & { options: string; help: string };

const toRow = (f: SectorField): FieldRow => ({
  ...f,
  options: f.options.join('\n'),
  help: f.help ?? '',
});

/** "Number of seats" -> "number_of_seats". */
const keyFor = (label: string, taken: string[]) => {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^(\d)/, 'f_$1')
      .slice(0, 36) || 'field';
  let key = base.length < 2 ? `${base}_x` : base;
  for (let i = 2; taken.includes(key); i++) key = `${base}_${i}`;
  return key;
};

function FieldsCard({ sector, onSaved }: { sector: AdminSectorDetail; onSaved: () => void }) {
  const [rows, setRows] = useState<FieldRow[]>(sector.fields.map(toRow));
  const [open, setOpen] = useState<string | null>(null);
  // Fields added since the last save get their key from their name when saved.
  const [fresh, setFresh] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const saved = JSON.stringify(sector.fields.map(toRow));
  const dirty = JSON.stringify(rows) !== saved;

  const update = (i: number, patch: Partial<FieldRow>) =>
    setRows((cur) => cur.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const move = (i: number, by: number) =>
    setRows((cur) => {
      const next = [...cur];
      const j = i + by;
      if (j < 0 || j >= next.length) return cur;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const add = () => {
    const key = keyFor(
      'New field',
      rows.map((r) => r.key),
    );
    setRows((cur) => [
      ...cur,
      {
        key,
        label: '',
        type: 'text',
        required: false,
        options: '',
        help: '',
        showOnCard: false,
      },
    ]);
    setFresh((cur) => [...cur, key]);
    setOpen(key);
  };

  const save = async () => {
    setBusy(true);
    setStatus(null);
    const taken = rows.filter((r) => !fresh.includes(r.key)).map((r) => r.key);
    const keyOf = (r: FieldRow) => {
      if (!fresh.includes(r.key) || !r.label.trim()) return r.key;
      const key = keyFor(r.label, taken);
      taken.push(key);
      return key;
    };
    try {
      const res = await api<{ data: { fields: SectorField[] } }>(`/admin/sectors/${sector.slug}`, {
        method: 'PATCH',
        body: {
          fields: rows.map((r) => ({
            ...r,
            key: keyOf(r),
            options: r.options
              .split('\n')
              .map((o) => o.trim())
              .filter(Boolean),
            help: r.help,
          })),
        },
      });
      setRows(res.data.fields.map(toRow));
      setFresh([]);
      setStatus({ ok: true, text: 'Fields saved. Listing forms use them now.' });
      setOpen(null);
      onSaved();
    } catch (err) {
      const first = err instanceof ApiError ? err.fieldErrors[0] : undefined;
      const row = first ? Number(first.path.split('.')[1]) : NaN;
      const label = Number.isNaN(row) ? '' : `${rows[row]?.label || `Field ${row + 1}`}: `;
      setStatus({ ok: false, text: `${label}${first?.message ?? message(err)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={sector.slug === 'jobs' ? 'Job post fields' : 'Listing fields'}
      description="Extra details businesses fill in for every listing in this sector, on top of name, description, price, photos and location."
    >
      {rows.length ? (
        <ol className="divide-y divide-border rounded-xl border border-border">
          {rows.map((r, i) => {
            const expanded = open === r.key;
            return (
              <li key={r.key} className="p-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setOpen(expanded ? null : r.key)}
                    aria-expanded={expanded}
                    className="min-w-0 flex-1 text-left"
                  >
                    <span className="block truncate font-medium">
                      {r.label || 'Untitled field'}
                      {r.required ? <span className="text-danger"> *</span> : null}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {SECTOR_FIELD_TYPE_LABELS[r.type]}
                      {r.showOnCard ? ' · on cards' : ''}
                    </span>
                  </button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move ${r.label || 'field'} up`}
                    disabled={i === 0}
                    onClick={() => move(i, -1)}
                  >
                    ↑
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Move ${r.label || 'field'} down`}
                    disabled={i === rows.length - 1}
                    onClick={() => move(i, 1)}
                  >
                    ↓
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label={`Remove ${r.label || 'field'}`}
                    onClick={() => setRows((cur) => cur.filter((_, j) => j !== i))}
                  >
                    <Icon name="x" />
                  </Button>
                </div>
                {expanded ? (
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <Field id={`f-${i}-label`} label="Field name">
                      <Input
                        id={`f-${i}-label`}
                        value={r.label}
                        placeholder="For example: Number of seats"
                        onChange={(e) => update(i, { label: e.target.value })}
                      />
                    </Field>
                    <Field id={`f-${i}-type`} label="Field type">
                      <Select
                        id={`f-${i}-type`}
                        value={r.type}
                        onChange={(e) => update(i, { type: e.target.value as SectorFieldType })}
                      >
                        {SECTOR_FIELD_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {SECTOR_FIELD_TYPE_LABELS[t]}
                          </option>
                        ))}
                      </Select>
                    </Field>
                    {CHOICE_FIELD_TYPES.includes(r.type) ? (
                      <Field
                        id={`f-${i}-options`}
                        label="Choices"
                        hint="One per line."
                        className="sm:col-span-2"
                      >
                        <Textarea
                          id={`f-${i}-options`}
                          rows={4}
                          value={r.options}
                          onChange={(e) => update(i, { options: e.target.value })}
                        />
                      </Field>
                    ) : null}
                    <Field
                      id={`f-${i}-help`}
                      label="Hint for businesses (optional)"
                      className="sm:col-span-2"
                    >
                      <Input
                        id={`f-${i}-help`}
                        value={r.help}
                        onChange={(e) => update(i, { help: e.target.value })}
                      />
                    </Field>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={r.required}
                        disabled={r.type === 'yes_no'}
                        onChange={(e) => update(i, { required: e.target.checked })}
                      />
                      Required
                    </label>
                    <label className="flex items-center gap-2 text-sm">
                      <input
                        type="checkbox"
                        className="size-4 accent-primary"
                        checked={r.showOnCard}
                        onChange={(e) => update(i, { showOnCard: e.target.checked })}
                      />
                      Show on listing cards
                    </label>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">
          No extra fields yet. Add one for anything businesses in this sector should tell customers,
          such as seats, fuel type or check-in time.
        </p>
      )}
      <div className="mt-4 flex flex-wrap items-center gap-3">
        <Button
          variant="outline"
          onClick={add}
          disabled={rows.length >= SECTOR_FIELD_RULES.maxFields}
        >
          Add field
        </Button>
        <Button onClick={() => void save()} disabled={busy || !dirty}>
          Save fields
        </Button>
        {status ? (
          <p role="status" className={status.ok ? 'text-sm text-success' : 'text-sm text-danger'}>
            {status.text}
          </p>
        ) : null}
      </div>
    </Card>
  );
}

function CategoriesCard({ sector, onSaved }: { sector: AdminSectorDetail; onSaved: () => void }) {
  const [name, setName] = useState('');
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null);
  const [confirm, setConfirm] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const base = `/admin/sectors/${sector.slug}/categories`;

  const run = async (call: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await call();
      onSaved();
      return true;
    } catch (err) {
      setError(message(err));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const add = async (e: FormEvent) => {
    e.preventDefault();
    if (await run(() => api(base, { method: 'POST', body: { name } }))) setName('');
  };

  return (
    <Card
      title="Categories"
      description="Help people filter the sector. Hidden categories stay on existing listings."
    >
      {error ? (
        <Alert tone="danger" className="mb-3">
          {error}
        </Alert>
      ) : null}
      {sector.categories.length ? (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {sector.categories.map((c) => (
            <li key={c.id} className="flex flex-wrap items-center gap-2 p-3">
              {editing?.id === c.id ? (
                <form
                  className="flex min-w-0 flex-1 gap-2"
                  onSubmit={(e) => {
                    e.preventDefault();
                    void run(() =>
                      api(`${base}/${c.id}`, { method: 'PATCH', body: { name: editing.name } }),
                    ).then((ok) => ok && setEditing(null));
                  }}
                >
                  <Input
                    aria-label="Category name"
                    value={editing.name}
                    onChange={(e) => setEditing({ id: c.id, name: e.target.value })}
                    className="min-w-0 flex-1"
                  />
                  <Button type="submit" size="sm" disabled={busy}>
                    Save
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                    Cancel
                  </Button>
                </form>
              ) : (
                <>
                  <div className="min-w-0 flex-1">
                    <p
                      id={`cat-${c.id}`}
                      className={c.isActive ? 'font-medium' : 'font-medium text-muted-foreground'}
                    >
                      {c.name}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {c.listings} listings{c.isActive ? '' : ' · hidden'}
                    </p>
                  </div>
                  <Switch
                    checked={c.isActive}
                    disabled={busy}
                    aria-label={`Show ${c.name}`}
                    onChange={(isActive) =>
                      void run(() =>
                        api(`${base}/${c.id}`, { method: 'PATCH', body: { isActive } }),
                      )
                    }
                  />
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => setEditing({ id: c.id, name: c.name })}
                  >
                    Rename
                  </Button>
                  {confirm === c.id ? (
                    <span className="flex items-center gap-1">
                      <Button
                        size="sm"
                        variant="outline"
                        className="text-danger"
                        disabled={busy}
                        onClick={() =>
                          void run(() => api(`${base}/${c.id}`, { method: 'DELETE' })).then(() =>
                            setConfirm(null),
                          )
                        }
                      >
                        Delete {c.name}
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirm(null)}>
                        Keep
                      </Button>
                    </span>
                  ) : (
                    <Button size="sm" variant="ghost" onClick={() => setConfirm(c.id)}>
                      Delete
                    </Button>
                  )}
                </>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">No categories yet.</p>
      )}
      <form onSubmit={(e) => void add(e)} className="mt-4 flex gap-2">
        <Input
          aria-label="New category name"
          placeholder="New category, for example: Vegan cafes"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-w-0 flex-1"
        />
        <Button type="submit" disabled={busy || name.trim().length < 2}>
          Add category
        </Button>
      </form>
    </Card>
  );
}

function DeleteCard({ sector, onDeleted }: { sector: AdminSectorDetail; onDeleted: () => void }) {
  const router = useRouter();
  const [typed, setTyped] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/admin/sectors/${sector.slug}`, { method: 'DELETE' });
      onDeleted();
      router.push('/admin/sectors' as Route);
    } catch (err) {
      setError(message(err));
      setBusy(false);
    }
  };

  return (
    <Card title="Delete sector" className="border-danger/40">
      {sector.totalListings ? (
        <p className="text-sm text-muted-foreground">
          This sector has {sector.totalListings} listings, so it cannot be deleted. Switch it off to
          hide it instead.
        </p>
      ) : (
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Deleting removes the sector, its fields and its categories for good. Type{' '}
            <strong className="text-foreground">{sector.slug}</strong> to confirm.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="flex flex-wrap gap-2">
            <Input
              aria-label="Type the sector address to confirm"
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="max-w-xs"
            />
            <Button
              variant="outline"
              className="border-danger text-danger hover:bg-danger/10"
              disabled={busy || typed !== sector.slug}
              onClick={() => void remove()}
            >
              Delete sector
            </Button>
          </div>
        </div>
      )}
    </Card>
  );
}
