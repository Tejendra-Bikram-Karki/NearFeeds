'use client';

import {
  MANAGE_ACTIONS,
  MANAGE_ACTIONS_NEEDING_REASON,
  MANAGE_BULK_MAX,
  MANAGE_STATUSES,
  type ManageAction,
  type ManageType,
  PLATFORM_ROLES,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { useAdminOverview } from '../admin-shell';
import { STATUS_TONE, TabBar, day, words } from '../admin-ui';

interface Row {
  id: string;
  title: string;
  detail: string;
  status: string;
  createdAt: string;
  owner: { id: string; name: string } | null;
  link: string | null;
  editable: string | null;
}

interface BulkResult {
  done: string[];
  failed: { id: string; message: string }[];
}

const TYPES: { value: ManageType; label: string }[] = [
  { value: 'job', label: 'Jobs' },
  { value: 'listing', label: 'Business listings' },
  { value: 'post', label: 'Feed posts' },
  { value: 'walker', label: 'Walk Together' },
  { value: 'reel', label: 'Reels' },
];

const ACTION_LABEL: Record<ManageAction, string> = {
  approve: 'Approve',
  pause: 'Pause',
  resume: 'Resume',
  close: 'Close',
  remove: 'Remove',
  restore: 'Restore',
  delete: 'Erase',
  suspend: 'Suspend',
};

const ACTION_HELP: Partial<Record<ManageAction, string>> = {
  remove: 'Hidden everywhere and the owner is told why. You can restore it later.',
  suspend: 'They leave Walk Together and their invitations are cancelled. You can restore them.',
  delete: 'Erased for good. This cannot be undone.',
};

/** Super Admin only: find content of any kind and act on many items at once. */
export function ManageView() {
  const { data: overview } = useAdminOverview();
  const isSuper = overview.roles.includes(PLATFORM_ROLES.SUPER_ADMIN);
  const [type, setType] = useState<ManageType>('job');
  const [status, setStatus] = useState('');
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [rows, setRows] = useState<Row[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<ManageAction | null>(null);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ action: ManageAction; r: BulkResult } | null>(null);
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const latest = useRef(0);

  const load = useCallback(
    async (after?: string) => {
      const id = ++latest.current;
      setError(null);
      const p = new URLSearchParams({ limit: '50' });
      if (status) p.set('status', status);
      if (search) p.set('q', search);
      if (after) p.set('cursor', after);
      try {
        const res = await api<{ data: Row[]; meta: { nextCursor: string | null } }>(
          `/admin/manage/${type}?${p.toString()}`,
        );
        if (id !== latest.current) return;
        setRows((prev) => (after ? [...(prev ?? []), ...res.data] : res.data));
        setCursor(res.meta.nextCursor);
      } catch (e) {
        if (id !== latest.current) return;
        setError(e instanceof ApiError ? e.message : 'Could not load this list.');
        if (!after) setRows([]);
      }
    },
    [type, status, search],
  );

  useEffect(() => {
    if (!isSuper) return;
    queueMicrotask(() => {
      setRows(null);
      setSelected(new Set());
      void load();
    });
  }, [isSuper, load]);

  if (!isSuper) {
    return (
      <Alert tone="warning">
        The bulk manager is for Super Admins only. Ask a Super Admin if you need something changed
        in bulk.
      </Alert>
    );
  }

  const switchType = (t: ManageType) => {
    setType(t);
    setStatus('');
    setPending(null);
    setResult(null);
    setEditing(null);
  };

  const allOnPage = Boolean(rows?.length) && rows!.every((r) => selected.has(r.id));
  const toggleAll = () =>
    setSelected(
      allOnPage ? new Set() : new Set((rows ?? []).slice(0, MANAGE_BULK_MAX).map((r) => r.id)),
    );
  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < MANAGE_BULK_MAX) next.add(id);
      return next;
    });

  const needsReason = pending ? MANAGE_ACTIONS_NEEDING_REASON.includes(pending) : false;
  const run = async () => {
    if (!pending) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: BulkResult }>(`/admin/manage/${type}/bulk`, {
        body: { ids: [...selected], action: pending, ...(reason.trim() ? { reason } : {}) },
      });
      setResult({ action: pending, r: res.data });
      setSelected(new Set(res.data.failed.map((f) => f.id)));
      setPending(null);
      setReason('');
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not do this.');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async () => {
    if (!editing) return;
    setBusy(true);
    try {
      await api(`/admin/manage/${type}/${editing.id}`, {
        method: 'PATCH',
        body: { text: editing.text },
      });
      setEditing(null);
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

  const titleOf = (id: string) => rows?.find((r) => r.id === id)?.title ?? id.slice(0, 8);

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Pick items with the boxes, then choose what to do with all of them at once. Up to{' '}
        {MANAGE_BULK_MAX} at a time. Every change is written to the audit log.
      </p>
      <TabBar label="Content type" tabs={TYPES} value={type} onChange={switchType} />

      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setSearch(q.trim());
        }}
      >
        <label className="text-sm">
          <span className="mb-1 block font-medium">Status</span>
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="h-10 rounded-lg border border-border bg-surface px-3 text-sm"
          >
            <option value="">All</option>
            {MANAGE_STATUSES[type].map((s) => (
              <option key={s} value={s}>
                {words(s)}
              </option>
            ))}
          </select>
        </label>
        <label className="min-w-48 flex-1 text-sm">
          <span className="mb-1 block font-medium">Search</span>
          <input
            type="search"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={
              type === 'job' || type === 'listing'
                ? 'Title or organization'
                : type === 'walker'
                  ? 'Name, area or bio'
                  : 'Text or author'
            }
            className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
          />
        </label>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>

      {error ? <Alert tone="danger">{error}</Alert> : null}
      {result ? (
        <div
          role="status"
          className={cn(
            'rounded-xl border px-4 py-3 text-sm',
            result.r.failed.length
              ? 'border-warning/40 bg-warning-soft'
              : 'border-success/40 bg-success-soft',
          )}
        >
          <p className="font-medium">
            {ACTION_LABEL[result.action]}: {result.r.done.length} done
            {result.r.failed.length ? `, ${result.r.failed.length} could not be changed` : ''}.
          </p>
          {result.r.failed.length ? (
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {result.r.failed.slice(0, 8).map((f) => (
                <li key={f.id}>
                  {titleOf(f.id)}: {f.message}
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}

      {selected.size ? (
        <div className="sticky top-28 z-20 space-y-3 rounded-2xl border border-primary/30 bg-surface/95 p-3 shadow-lg shadow-primary/10 backdrop-blur md:top-32">
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-sm font-semibold">{selected.size} selected</span>
            {MANAGE_ACTIONS[type].map((a) => (
              <Button
                key={a}
                size="sm"
                variant={a === 'delete' ? 'outline' : pending === a ? 'primary' : 'ghost'}
                className={cn(
                  a === 'delete' && 'border-danger/40 text-danger hover:bg-danger-soft',
                )}
                onClick={() => {
                  setPending(a);
                  setResult(null);
                }}
              >
                {ACTION_LABEL[a]}
              </Button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSelected(new Set());
                setPending(null);
              }}
              className="ml-auto text-sm text-muted-foreground hover:underline"
            >
              Clear
            </button>
          </div>
          {pending ? (
            <div className="space-y-2 border-t border-border pt-3">
              <p className={cn('text-sm', pending === 'delete' && 'font-medium text-danger')}>
                {ACTION_LABEL[pending]} {selected.size} {selected.size === 1 ? 'item' : 'items'}?{' '}
                {ACTION_HELP[pending] ?? ''}
              </p>
              {needsReason || pending === 'delete' ? (
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">
                    Reason{needsReason ? '' : ' (optional, kept in the audit log)'}
                  </span>
                  <input
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                    maxLength={500}
                    placeholder="For example: spam, scam, duplicate"
                    className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                  />
                </label>
              ) : null}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  disabled={busy || (needsReason && reason.trim().length < 3)}
                  className={cn(pending === 'delete' && 'bg-danger hover:bg-danger/90')}
                  onClick={() => void run()}
                >
                  {busy
                    ? 'Working…'
                    : `Yes, ${ACTION_LABEL[pending].toLowerCase()} ${selected.size}`}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setPending(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
        <div className="flex items-center gap-3 border-b border-border bg-muted/50 px-4 py-2.5 text-sm">
          <input
            type="checkbox"
            aria-label="Select all on this page"
            checked={allOnPage}
            onChange={toggleAll}
            disabled={!rows?.length}
            className="size-4 accent-[var(--color-primary)]"
          />
          <span className="font-medium">
            {rows === null ? 'Loading…' : `${rows.length}${cursor ? '+' : ''} shown`}
          </span>
        </div>
        {rows?.length === 0 ? (
          <p className="p-8 text-center text-sm text-muted-foreground">Nothing matches.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {rows?.map((r) => (
            <li
              key={r.id}
              className={cn('flex gap-3 px-4 py-3', selected.has(r.id) && 'bg-primary-soft/40')}
            >
              <input
                type="checkbox"
                aria-label={`Select ${r.title}`}
                checked={selected.has(r.id)}
                onChange={() => toggle(r.id)}
                className="mt-1 size-4 shrink-0 accent-[var(--color-primary)]"
              />
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 font-medium break-words">{r.title}</p>
                  <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{words(r.status)}</Badge>
                </div>
                <p className="mt-0.5 text-sm text-muted-foreground">{r.detail}</p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {r.owner ? (
                    <>
                      By{' '}
                      <Link
                        href={`/admin/users/${r.owner.id}` as Route}
                        className="hover:text-primary hover:underline"
                      >
                        {r.owner.name}
                      </Link>{' '}
                      ·{' '}
                    </>
                  ) : null}
                  {day(r.createdAt)}
                  {r.link ? (
                    <>
                      {' · '}
                      <Link href={r.link as Route} className="text-primary hover:underline">
                        Open
                      </Link>
                    </>
                  ) : null}
                  {r.editable !== null ? (
                    <>
                      {' · '}
                      <button
                        type="button"
                        onClick={() => setEditing({ id: r.id, text: r.editable ?? '' })}
                        className="text-primary hover:underline"
                      >
                        Edit text
                      </button>
                    </>
                  ) : (
                    <>
                      {' · '}
                      <Link
                        href={
                          `/admin/${type === 'job' ? 'jobs' : 'listings'}?status=all&q=${encodeURIComponent(r.title)}` as Route
                        }
                        className="text-primary hover:underline"
                      >
                        Details and edit
                      </Link>
                    </>
                  )}
                </p>
                {editing?.id === r.id ? (
                  <div className="mt-2 space-y-2">
                    <label htmlFor={`edit-${r.id}`} className="sr-only">
                      Text
                    </label>
                    <textarea
                      id={`edit-${r.id}`}
                      rows={4}
                      value={editing.text}
                      maxLength={type === 'post' ? 3000 : type === 'reel' ? 500 : 300}
                      onChange={(e) => setEditing({ id: r.id, text: e.target.value })}
                      className="w-full rounded-xl border border-border bg-surface px-3 py-2 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
                    />
                    <div className="flex gap-2">
                      <Button size="sm" disabled={busy} onClick={() => void saveEdit()}>
                        Save
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  </div>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
        {cursor ? (
          <div className="border-t border-border p-3 text-center">
            <Button size="sm" variant="outline" onClick={() => void load(cursor)}>
              Load more
            </Button>
          </div>
        ) : null}
      </div>
    </div>
  );
}
