'use client';

import {
  JOB_STATUS_LABELS,
  PLATFORM_PERMISSIONS as P,
  REPORT_REASON_LABELS,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useAdminOverview, useCan } from '../admin-shell';
import { STATUS_TONE, TabBar, dateTime, day, words } from '../admin-ui';

type ContentType = 'job' | 'listing';

export interface ContentItem {
  id: string;
  title: string;
  description: string;
  status: string;
  displayStatus: string;
  kind: string;
  area: string;
  moderationReason: string | null;
  publishedAt: string | null;
  expiresAt: string | null;
  updatedAt: string;
  createdAt: string;
  paidAt: string | null;
  promotionTier: 'featured' | 'premium' | null;
  promotedUntil: string | null;
  promoted: boolean;
  applications: number;
  openReports: number;
  sector: { slug: string; name: string };
  category: { id: string; name: string } | null;
  organization: { id: string; name: string; slug: string; verification: string; status: string };
  createdBy: { id: string; fullName: string };
}

interface ContentDetail extends ContentItem {
  reports: {
    id: string;
    reason: string;
    details: string | null;
    status: string;
    createdAt: string;
  }[];
  history: { id: string; action: string; occurredAt: string; metadata: Record<string, unknown> }[];
}

type Counts = {
  jobs: Record<string, number>;
  listings: Record<string, number>;
  reports: Record<string, number>;
};

const TABS = [
  { value: 'pending_approval', label: 'Waiting' },
  { value: 'published', label: 'Live' },
  { value: 'reported', label: 'Reported' },
  { value: 'promoted', label: 'Boosted' },
  { value: 'paused', label: 'Paused' },
  { value: 'awaiting_payment', label: 'Unpaid' },
  { value: 'expired', label: 'Expired' },
  { value: 'rejected', label: 'Declined / taken down' },
  { value: 'closed', label: 'Closed' },
  { value: 'removed', label: 'Removed' },
  { value: 'draft', label: 'Drafts' },
  { value: 'all', label: 'All' },
] as const;
type Tab = (typeof TABS)[number]['value'];

/** Which actions make sense in each state (the API enforces the same rules). */
const ACTIONS_BY_STATE: Record<string, string[]> = {
  pending_approval: ['approve', 'decline', 'close', 'remove'],
  awaiting_payment: ['approve', 'decline', 'close', 'remove'],
  published: ['take_down', 'pause', 'extend', 'promote', 'close', 'remove'],
  paused: ['resume', 'republish', 'take_down', 'extend', 'close', 'remove'],
  expired: ['republish', 'extend', 'take_down', 'close', 'remove'],
  rejected: ['approve', 'republish', 'remove'],
  closed: ['republish', 'remove'],
  draft: ['republish', 'close', 'remove'],
  removed: ['restore'],
};

const ACTION_LABELS: Record<string, string> = {
  approve: 'Approve and publish',
  decline: 'Decline',
  take_down: 'Take down',
  republish: 'Republish',
  pause: 'Pause',
  resume: 'Resume',
  close: 'Close',
  remove: 'Remove',
  restore: 'Restore',
  extend: 'Extend',
  promote: 'Boost',
  unpromote: 'End boost',
};

/** What happened, in words, after each action. */
const DONE_TEXT: Record<string, (title: string, notified: boolean) => string> = {
  approve: (t) => `"${t}" is approved and now live.`,
  decline: (t, n) => `"${t}" was declined.${n ? ' The owner sees your reason.' : ''}`,
  take_down: (t, n) => `"${t}" was taken down.${n ? ' The owner sees your reason.' : ''}`,
  republish: (t) => `"${t}" is live again.`,
  pause: (t) => `"${t}" is paused.`,
  resume: (t) => `"${t}" is live again.`,
  close: (t) => `"${t}" is closed.`,
  remove: (t, n) => `"${t}" was removed.${n ? ' The owner sees your reason.' : ''}`,
  restore: (t) => `"${t}" was restored.`,
  extend: (t) => `"${t}" now runs longer.`,
  promote: (t) => `"${t}" is boosted.`,
  unpromote: (t) => `The boost on "${t}" has ended.`,
};

/** Actions that need a reason the owner will read. */
const NEEDS_REASON = new Set(['decline', 'take_down', 'remove']);
const NEEDS_DAYS = new Set(['extend', 'promote']);
const EDIT_ACTIONS = new Set(['extend', 'promote', 'unpromote']);

const statusLabel = (s: string) =>
  JOB_STATUS_LABELS[s as keyof typeof JOB_STATUS_LABELS] ?? words(s);

/**
 * One place to run every job or business listing: review the queue, take down,
 * republish, pause, close, remove and restore, extend, boost, edit and delete.
 */
export function ContentManager({ type }: { type: ContentType }) {
  const params = useSearchParams();
  const router = useRouter();
  const base = type === 'job' ? '/admin/jobs' : '/admin/listings';
  const tab = (TABS.find((t) => t.value === params.get('status'))?.value ??
    'pending_approval') as Tab;
  const [q, setQ] = useState(params.get('q') ?? '');
  const query = params.get('q') ?? '';
  const list = useApi<ContentItem[]>(
    `/admin/content/${type}?status=${tab}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  const counts = useApi<Counts>('/admin/content/counts');
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const own = type === 'job' ? counts.data?.jobs : counts.data?.listings;
  const noun = type === 'job' ? 'job' : 'listing';

  const go = (status: Tab, search = query) => {
    setMessage(null);
    const sp = new URLSearchParams({ status });
    if (search) sp.set('q', search);
    router.replace(`${base}?${sp.toString()}` as Route);
  };

  const done = (text: string) => {
    setMessage({ tone: 'success', text });
    list.reload();
    counts.reload();
    overview.reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TabBar
          label={`${noun} status`}
          tabs={TABS.map((t) => ({
            value: t.value,
            label: t.label,
            count:
              t.value === 'reported'
                ? counts.data?.reports[type]
                : t.value === 'all' || t.value === 'expired' || t.value === 'promoted'
                  ? undefined
                  : own?.[t.value],
          }))}
          value={tab}
          onChange={(v) => go(v)}
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            go(tab, q.trim());
          }}
        >
          <Input
            aria-label={`Search ${noun}s`}
            placeholder="Title or organization"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>
      {tab === 'pending_approval' ? (
        <p className="text-sm text-muted-foreground">
          {type === 'job' ? 'Jobs' : 'Listings'} from organizations without the Business Verified
          badge wait here. Check that it is real, legal and clearly described.
        </p>
      ) : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {list.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">Nothing here.</p>
        </Card>
      ) : null}
      <ul className="space-y-3">
        {list.data?.map((item) => (
          <li key={item.id}>
            <ContentRow
              item={item}
              type={type}
              onDone={done}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
      {list.data?.length === 100 ? (
        <p className="text-sm text-muted-foreground">
          Showing the first 100. Search to narrow the list.
        </p>
      ) : null}
    </div>
  );
}

function ContentRow({
  item,
  type,
  onDone,
  onError,
}: {
  item: ContentItem;
  type: ContentType;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [open, setOpen] = useState(item.displayStatus === 'pending_approval');
  const publicHref =
    type === 'job' ? `/jobs/${item.id}` : `/explore/${item.sector.slug}/${item.id}`;

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 space-y-1">
          <h3 className="text-base font-semibold">{item.title}</h3>
          <p className="text-sm">
            <Link
              href={`/companies/${item.organization.slug}` as Route}
              className="hover:underline"
            >
              {item.organization.name}
            </Link>
            <span className="text-muted-foreground">
              {' '}
              · {item.organization.verification === 'verified' ? 'Verified' : 'Not verified'}
              {item.organization.status !== 'active' ? ` · ${words(item.organization.status)}` : ''}
            </span>
          </p>
          <p className="text-sm text-muted-foreground">
            {type === 'listing' ? `${item.sector.name} · ${words(item.kind)} · ` : ''}
            {item.area}
            {item.category ? ` · ${item.category.name}` : ''}
            {type === 'job' ? ` · ${item.applications} applications` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {item.publishedAt
              ? `Published ${day(item.publishedAt)}`
              : `Created ${day(item.createdAt)}`}
            {item.expiresAt ? ` · ends ${day(item.expiresAt)}` : ''} · updated{' '}
            {dateTime(item.updatedAt)}
            {item.paidAt ? ` · paid ${day(item.paidAt)}` : ''}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {item.promoted ? (
            <Badge tone="info">
              {item.promotionTier === 'premium' ? 'Premium' : 'Featured'} until{' '}
              {day(item.promotedUntil)}
            </Badge>
          ) : null}
          {item.openReports ? (
            <Badge tone="danger">
              {item.openReports} report{item.openReports === 1 ? '' : 's'}
            </Badge>
          ) : null}
          <Badge tone={STATUS_TONE[item.displayStatus] ?? 'neutral'}>
            {statusLabel(item.displayStatus)}
          </Badge>
        </div>
      </div>
      {item.moderationReason ? (
        <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-danger">
          Reason given: {item.moderationReason}
        </p>
      ) : null}
      <div className="mt-3 flex flex-wrap gap-4 text-sm">
        <button
          type="button"
          className="font-medium text-primary hover:underline"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
        >
          {open ? 'Hide details and actions' : 'Details and actions'}
        </button>
        {item.displayStatus === 'published' ? (
          <Link href={publicHref as Route} className="text-primary hover:underline" target="_blank">
            Open public page
          </Link>
        ) : null}
      </div>
      {open ? (
        <ContentDetailPanel id={item.id} type={type} onDone={onDone} onError={onError} />
      ) : null}
    </Card>
  );
}

function ContentDetailPanel({
  id,
  type,
  onDone,
  onError,
}: {
  id: string;
  type: ContentType;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const detail = useApi<ContentDetail>(`/admin/content/item/${id}`);
  const can = useCan();
  const [action, setAction] = useState<string | null>(null);
  const [reason, setReason] = useState('');
  const [days, setDays] = useState('30');
  const [tier, setTier] = useState<'featured' | 'premium'>(type === 'job' ? 'premium' : 'featured');
  const [notify, setNotify] = useState(true);
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  if (detail.error) return <Alert tone="danger">{detail.error.message}</Alert>;
  if (!detail.data) return <p className="mt-3 text-sm text-muted-foreground">Loading...</p>;
  const d = detail.data;
  const noun = type === 'job' ? 'job' : 'listing';
  const available = (ACTIONS_BY_STATE[d.displayStatus] ?? []).filter(
    (a) => !EDIT_ACTIONS.has(a) || can(P.LISTINGS_EDIT),
  );
  if (d.promoted && can(P.LISTINGS_EDIT)) available.push('unpromote');

  const run = async (name: string) => {
    setPending(true);
    try {
      await api(`/admin/content/item/${id}/action`, {
        body: {
          action: name,
          reason: reason.trim() || undefined,
          days: NEEDS_DAYS.has(name) ? Number(days) : undefined,
          tier: name === 'promote' ? tier : undefined,
          notifyOwner: notify,
        },
      });
      setAction(null);
      setReason('');
      detail.reload();
      onDone(
        DONE_TEXT[name]?.(d.title, notify) ?? `${ACTION_LABELS[name]}: done for "${d.title}".`,
      );
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not do that.');
    } finally {
      setPending(false);
    }
  };

  const erase = async () => {
    setPending(true);
    try {
      await api(
        `/admin/content/item/${id}${reason.trim() ? `?reason=${encodeURIComponent(reason.trim())}` : ''}`,
        { method: 'DELETE' },
      );
      onDone(`"${d.title}" was deleted.`);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not delete it.');
      setPending(false);
    }
  };

  return (
    <div className="mt-4 space-y-4 border-t border-border pt-4 text-sm">
      {editing ? (
        <EditForm
          item={d}
          onCancel={() => setEditing(false)}
          onSaved={() => {
            setEditing(false);
            detail.reload();
            onDone(`"${d.title}" was saved.`);
          }}
          onError={onError}
        />
      ) : (
        <p className="max-h-64 overflow-y-auto whitespace-pre-line">{d.description}</p>
      )}

      {d.reports.length ? (
        <div>
          <h4 className="font-medium">Reports</h4>
          <ul className="mt-2 space-y-1">
            {d.reports.map((r) => (
              <li key={r.id} className="flex flex-wrap gap-2">
                <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{words(r.status)}</Badge>
                <span>
                  {REPORT_REASON_LABELS[r.reason as keyof typeof REPORT_REASON_LABELS] ?? r.reason}
                </span>
                {r.details ? <span className="text-muted-foreground">“{r.details}”</span> : null}
                <span className="text-xs text-muted-foreground">{dateTime(r.createdAt)}</span>
              </li>
            ))}
          </ul>
          <Link
            href={'/admin/reports' as Route}
            className="mt-1 inline-block text-primary hover:underline"
          >
            Decide reports in the Reports centre
          </Link>
        </div>
      ) : null}

      {action ? (
        <div className="space-y-3 rounded-lg bg-muted p-4">
          <p className="font-medium">
            {ACTION_LABELS[action]} “{d.title}”
          </p>
          {NEEDS_DAYS.has(action) ? (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field id={`days-${id}`} label="Days">
                <Input
                  id={`days-${id}`}
                  type="number"
                  min={1}
                  max={365}
                  value={days}
                  onChange={(e) => setDays(e.target.value)}
                />
              </Field>
              {action === 'promote' ? (
                <Field
                  id={`tier-${id}`}
                  label="Boost"
                  hint="Premium jobs also reach people up to twice as far away and alert nearby job seekers."
                >
                  <Select
                    id={`tier-${id}`}
                    value={tier}
                    onChange={(e) => setTier(e.target.value as 'featured' | 'premium')}
                  >
                    <option value="featured">Featured (shown first)</option>
                    <option value="premium">Premium (first, wider reach, alerts)</option>
                  </Select>
                </Field>
              ) : null}
            </div>
          ) : null}
          <Field
            id={`reason-${id}`}
            label={NEEDS_REASON.has(action) ? 'Reason (the owner sees this)' : 'Note (optional)'}
          >
            <Textarea
              id={`reason-${id}`}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <label className="flex items-center gap-2">
            <input type="checkbox" checked={notify} onChange={(e) => setNotify(e.target.checked)} />
            Tell the {noun}&apos;s owner
          </label>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={pending || (NEEDS_REASON.has(action) && reason.trim().length < 3)}
              onClick={() => void run(action)}
            >
              {ACTION_LABELS[action]}
            </Button>
            <Button variant="ghost" onClick={() => setAction(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : deleting ? (
        <div className="space-y-3 rounded-lg bg-danger-soft p-4">
          <p className="font-medium text-danger">
            Delete “{d.title}” for good? This cannot be undone.
            {d.applications ? ' It has applications, so it can only be removed.' : ''}
          </p>
          <Field id={`del-${id}`} label="Reason (optional; the owner is told if you give one)">
            <Textarea
              id={`del-${id}`}
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="flex flex-wrap gap-2">
            <Button disabled={pending} onClick={() => void erase()}>
              Delete for good
            </Button>
            <Button variant="ghost" onClick={() => setDeleting(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">
          {available.map((a) => (
            <Button
              key={a}
              size="sm"
              variant={
                a === 'approve' || a === 'republish' || a === 'restore' ? 'primary' : 'outline'
              }
              disabled={pending}
              onClick={() => {
                setReason('');
                if (NEEDS_REASON.has(a) || NEEDS_DAYS.has(a) || a === 'pause' || a === 'close') {
                  setAction(a);
                } else {
                  void run(a);
                }
              }}
            >
              {ACTION_LABELS[a]}
            </Button>
          ))}
          {can(P.LISTINGS_EDIT) && !editing ? (
            <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
              Edit
            </Button>
          ) : null}
          {can(P.LISTINGS_DELETE) ? (
            <Button
              size="sm"
              variant="ghost"
              className="text-danger"
              onClick={() => setDeleting(true)}
            >
              Delete
            </Button>
          ) : null}
        </div>
      )}

      {d.history.length ? (
        <details>
          <summary className="cursor-pointer text-muted-foreground">
            History ({d.history.length})
          </summary>
          <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
            {d.history.map((h) => (
              <li key={h.id}>
                {dateTime(h.occurredAt)} · {words(h.action)}
                {typeof h.metadata?.['action'] === 'string'
                  ? ` · ${words(h.metadata['action'])}`
                  : ''}
                {typeof h.metadata?.['reason'] === 'string' ? ` · “${h.metadata['reason']}”` : ''}
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}

function EditForm({
  item,
  onCancel,
  onSaved,
  onError,
}: {
  item: ContentItem;
  onCancel: () => void;
  onSaved: () => void;
  onError: (text: string) => void;
}) {
  const [title, setTitle] = useState(item.title);
  const [description, setDescription] = useState(item.description);
  const [expires, setExpires] = useState(item.expiresAt ? item.expiresAt.slice(0, 10) : '');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);

  const save = async () => {
    setPending(true);
    try {
      await api(`/admin/content/item/${item.id}`, {
        method: 'PATCH',
        body: {
          title: title !== item.title ? title : undefined,
          description: description !== item.description ? description : undefined,
          expiresAt:
            expires && expires !== item.expiresAt?.slice(0, 10)
              ? new Date(`${expires}T23:59:59`).toISOString()
              : undefined,
          note: note.trim() || undefined,
        },
      });
      onSaved();
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not save.');
      setPending(false);
    }
  };

  return (
    <div className="space-y-3">
      <Field id={`t-${item.id}`} label="Title">
        <Input id={`t-${item.id}`} value={title} onChange={(e) => setTitle(e.target.value)} />
      </Field>
      <Field id={`d-${item.id}`} label="Description">
        <Textarea
          id={`d-${item.id}`}
          rows={8}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id={`e-${item.id}`} label="Ends on">
          <Input
            id={`e-${item.id}`}
            type="date"
            value={expires}
            onChange={(e) => setExpires(e.target.value)}
          />
        </Field>
        <Field id={`n-${item.id}`} label="Note to the owner (optional)">
          <Input id={`n-${item.id}`} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button disabled={pending} onClick={() => void save()}>
          Save changes
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
