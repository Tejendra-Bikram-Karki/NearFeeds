'use client';

import {
  MODERATION_CRITERIA,
  MODERATION_CRITERIA_LABELS,
  PLATFORM_PERMISSIONS as P,
  REPORT_ACTIONS,
  REPORT_ACTION_LABELS,
  REPORT_TARGETS,
  REPORT_TARGET_LABELS,
  type ModerationCriterion,
  type ReportAction,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useAdminOverview, useCan } from '../admin-shell';
import { STATUS_TONE, TabBar, dateTime, words } from '../admin-ui';

interface ReportGroup {
  targetType: string;
  targetId: string;
  target: { title: string; status: string; link: string | null } | null;
  count: number;
  reasons: { reason: string; label: string; count: number }[];
  ownerAcceptedReports: number;
  latestAt: string;
  reports: {
    id: string;
    reason: string;
    details: string | null;
    status: string;
    action: string | null;
    criteria: string[];
    decisionNote: string | null;
    reviewedAt: string | null;
    createdAt: string;
    reporter: { id: string; name: string } | null;
  }[];
}

type Status = 'open' | 'accepted' | 'rejected' | 'all';

/**
 * Every report from members in one queue, grouped by what was reported. A
 * moderator accepts (ticking the rules broken and choosing what happens) or
 * rejects, and the reporters and the owner are told.
 */
export function ReportsCentre() {
  const [status, setStatus] = useState<Status>('open');
  const [type, setType] = useState('');
  const list = useApi<ReportGroup[]>(
    `/admin/reports?status=${status}${type ? `&targetType=${type}` : ''}`,
  );
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TabBar
          label="Report status"
          value={status}
          onChange={(v) => {
            setMessage(null);
            setStatus(v);
          }}
          tabs={[
            { value: 'open', label: 'Open', count: overview.data.reports?.open },
            { value: 'accepted', label: 'Accepted' },
            { value: 'rejected', label: 'Rejected' },
            { value: 'all', label: 'All' },
          ]}
        />
        <Select
          aria-label="What was reported"
          className="w-auto"
          value={type}
          onChange={(e) => setType(e.target.value)}
        >
          <option value="">Everything</option>
          {REPORT_TARGETS.map((t) => (
            <option key={t} value={t}>
              {REPORT_TARGET_LABELS[t]}
            </option>
          ))}
        </Select>
      </div>
      <p className="text-sm text-muted-foreground">
        Reports from three different people pause a job or listing automatically until you decide.
        Posts and Walk Together reports also have their own tabs.
      </p>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {list.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No reports here.</p>
        </Card>
      ) : null}
      <ul className="space-y-3">
        {list.data?.map((g) => (
          <li key={`${g.targetType}:${g.targetId}`}>
            <ReportCard
              group={g}
              onDone={(text) => {
                setMessage({ tone: 'success', text });
                list.reload();
                overview.reload();
              }}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportCard({
  group,
  onDone,
  onError,
}: {
  group: ReportGroup;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const can = useCan();
  const open = group.reports.some((r) => r.status === 'open');
  const [deciding, setDeciding] = useState<'accept' | 'reject' | null>(null);
  const [criteria, setCriteria] = useState<ModerationCriterion[]>([]);
  const [action, setAction] = useState<ReportAction>('take_down');
  const [note, setNote] = useState('');
  const [pending, setPending] = useState(false);
  const title = group.target?.title ?? 'Deleted item';
  const actions = REPORT_ACTIONS.filter(
    (a) =>
      (a !== 'suspend_owner' || can(P.USERS_MANAGE)) &&
      // Only jobs, listings, posts and reels can be taken down or paused themselves.
      (!['take_down', 'pause'].includes(a) ||
        ['job', 'listing', 'post', 'reel'].includes(group.targetType)),
  );

  const decide = async () => {
    setPending(true);
    try {
      await api('/admin/reports/decision', {
        body: {
          targetType: group.targetType,
          targetId: group.targetId,
          decision: deciding,
          action: deciding === 'accept' ? action : 'none',
          criteria: deciding === 'accept' ? criteria : [],
          note: note.trim() || undefined,
        },
      });
      onDone(
        deciding === 'accept'
          ? `Reports on "${title}" accepted: ${REPORT_ACTION_LABELS[action]}.`
          : `Reports on "${title}" rejected. Nothing changed.`,
      );
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not save the decision.');
      setPending(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            {REPORT_TARGET_LABELS[group.targetType as keyof typeof REPORT_TARGET_LABELS] ??
              group.targetType}
            {group.target?.status ? ` · ${words(group.target.status)}` : ''}
          </p>
          <h3 className="text-base font-semibold">
            {group.target?.link ? (
              <Link href={group.target.link as Route} className="hover:underline" target="_blank">
                {title}
              </Link>
            ) : (
              title
            )}
          </h3>
          <p className="flex flex-wrap gap-2 text-sm">
            {group.reasons.map((r) => (
              <Badge key={r.reason} tone="warning">
                {r.label} × {r.count}
              </Badge>
            ))}
          </p>
          <p className="text-xs text-muted-foreground">
            Latest {dateTime(group.latestAt)}
            {group.ownerAcceptedReports
              ? ` · owner has ${group.ownerAcceptedReports} accepted report${group.ownerAcceptedReports === 1 ? '' : 's'} before`
              : ''}
          </p>
        </div>
        <Badge tone={open ? 'warning' : 'neutral'}>
          {group.count} report{group.count === 1 ? '' : 's'}
        </Badge>
      </div>

      <details className="mt-3 text-sm">
        <summary className="cursor-pointer text-primary">What people said</summary>
        <ul className="mt-2 space-y-2">
          {group.reports.map((r) => (
            <li key={r.id} className="rounded-md bg-muted p-2">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone={STATUS_TONE[r.status] ?? 'neutral'}>{words(r.status)}</Badge>
                <span className="font-medium">{words(r.reason)}</span>
                <span className="text-xs text-muted-foreground">
                  {r.reporter?.name ?? 'Member'} · {dateTime(r.createdAt)}
                </span>
              </div>
              {r.details ? <p className="mt-1">“{r.details}”</p> : null}
              {r.reviewedAt ? (
                <p className="mt-1 text-xs text-muted-foreground">
                  Decided {dateTime(r.reviewedAt)}
                  {r.action
                    ? ` · ${REPORT_ACTION_LABELS[r.action as ReportAction] ?? r.action}`
                    : ''}
                  {r.criteria.length
                    ? ` · ${r.criteria.map((c) => MODERATION_CRITERIA_LABELS[c as ModerationCriterion] ?? c).join(', ')}`
                    : ''}
                  {r.decisionNote ? ` · “${r.decisionNote}”` : ''}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </details>

      {open && can(P.REPORTS_ACT) ? (
        <div className="mt-4 border-t border-border pt-4 text-sm">
          {deciding === null ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={() => setDeciding('accept')}>
                Accept report
              </Button>
              <Button size="sm" variant="outline" onClick={() => setDeciding('reject')}>
                Reject report
              </Button>
            </div>
          ) : (
            <div className="space-y-3">
              {deciding === 'accept' ? (
                <>
                  <fieldset>
                    <legend className="font-medium">Which rules were broken?</legend>
                    <div className="mt-2 grid gap-1 sm:grid-cols-2">
                      {MODERATION_CRITERIA.map((c) => (
                        <label key={c} className="flex items-start gap-2">
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={criteria.includes(c)}
                            onChange={(e) =>
                              setCriteria((prev) =>
                                e.target.checked ? [...prev, c] : prev.filter((x) => x !== c),
                              )
                            }
                          />
                          {MODERATION_CRITERIA_LABELS[c]}
                        </label>
                      ))}
                    </div>
                  </fieldset>
                  <Field id={`act-${group.targetId}`} label="What happens">
                    <Select
                      id={`act-${group.targetId}`}
                      value={action}
                      onChange={(e) => setAction(e.target.value as ReportAction)}
                    >
                      {actions.map((a) => (
                        <option key={a} value={a}>
                          {REPORT_ACTION_LABELS[a]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </>
              ) : null}
              <Field
                id={`note-${group.targetId}`}
                label={
                  deciding === 'accept' && action !== 'none'
                    ? 'Note to the owner'
                    : 'Note (optional)'
                }
              >
                <Textarea
                  id={`note-${group.targetId}`}
                  rows={2}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={
                    pending ||
                    (deciding === 'accept' &&
                      (criteria.length === 0 || (action !== 'none' && note.trim().length < 3)))
                  }
                  onClick={() => void decide()}
                >
                  {deciding === 'accept' ? 'Accept and apply' : 'Reject reports'}
                </Button>
                <Button variant="ghost" onClick={() => setDeciding(null)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
