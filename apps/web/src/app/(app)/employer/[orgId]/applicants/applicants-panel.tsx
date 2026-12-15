'use client';

import {
  EMPLOYER_APPLICATION_STATUS_LABELS,
  INTERVIEW_MODE_LABELS,
  type InterviewMode,
  ORGANIZATION_PERMISSIONS as O,
} from '@nearfeeds/constants';
import { Alert, Card, Select, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import {
  ApplicationStatusBadge,
  PipelineTracker,
} from '../../../../../components/application-status';
import {
  type EmployerJob,
  type OrgApplicant,
  experienceLabel,
  formatWhen,
  initials,
} from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';

const FILTERS = [
  '',
  'submitted',
  'screening',
  'shortlisted',
  'interview_scheduled',
  'interviewed',
  'on_hold',
  'hired',
  'declined',
  'rejected',
  'withdrawn',
] as const;

/** Board columns: the active stages, left to right. */
const COLUMNS = [
  'submitted',
  'screening',
  'shortlisted',
  'interview_scheduled',
  'interviewed',
  'on_hold',
  'hired',
] as const;

const INACTIVE = new Set(['declined', 'rejected', 'withdrawn']);

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days < 30 ? `${days} days ago` : new Date(iso).toLocaleDateString('en-GB');
};

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-primary-soft to-primary/20 font-semibold text-primary',
        className ?? 'size-10 text-sm',
      )}
    >
      {initials(name)}
    </span>
  );
}

function Chips({ a }: { a: OrgApplicant }) {
  return (
    <span className="flex flex-wrap gap-1.5">
      {a.screeningPassed !== null ? (
        <span
          className={cn(
            'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
            a.screeningPassed ? 'bg-success-soft text-success' : 'bg-warning-soft text-warning',
          )}
        >
          <span aria-hidden>{a.screeningPassed ? '✓' : '!'}</span>{' '}
          {a.screeningPassed ? 'Meets must-haves' : 'Misses a must-have'}
        </span>
      ) : null}
      {a.aiScore !== null ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
          <span aria-hidden>✨</span> AI {a.aiScore}/100
        </span>
      ) : null}
      {a.assignee ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
          <span aria-hidden>👤</span> {a.assignee.name}
        </span>
      ) : null}
      {a.nextInterview ? (
        <span className="inline-flex items-center gap-1 rounded-full bg-primary-soft px-2 py-0.5 text-xs font-medium text-primary">
          <span aria-hidden>📅</span> {formatWhen(a.nextInterview.scheduledAt)} ·{' '}
          {INTERVIEW_MODE_LABELS[a.nextInterview.mode as InterviewMode]}
        </span>
      ) : null}
    </span>
  );
}

/** Everyone who applied, as a list or a board, filtered by job, stage and assignee. */
export function ApplicantsPanel() {
  const { org, can } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const jobId = params.get('jobId') ?? '';
  const status = params.get('status') ?? '';
  const view = params.get('view') === 'board' ? 'board' : 'list';
  const readAll = can(O.APPLICATIONS_READ);
  const mine = params.get('assigned') === 'me' || !readAll;
  const jobs = useApi<EmployerJob[]>(can(O.JOBS_READ) ? `/orgs/${org.id}/jobs` : null);
  const query = new URLSearchParams({ limit: '100' });
  if (jobId) query.set('jobId', jobId);
  if (status && view === 'list') query.set('status', status);
  if (mine) query.set('assigned', 'me');
  const passedOnly = params.get('screening') === 'passed';
  if (passedOnly) query.set('screening', 'passed');
  const list = useApi<
    OrgApplicant[],
    { counts: Record<string, number>; assignedToMe: number; onlyMine: boolean }
  >(`/orgs/${org.id}/applications?${query.toString()}`);
  const counts = list.meta?.counts;

  const go = (next: {
    jobId?: string;
    status?: string;
    view?: string;
    assigned?: string;
    screening?: string;
  }) => {
    const p = new URLSearchParams();
    const values = {
      jobId: next.jobId ?? jobId,
      status: next.status ?? status,
      view: next.view ?? (view === 'board' ? 'board' : ''),
      assigned: next.assigned ?? params.get('assigned') ?? '',
      screening: next.screening ?? params.get('screening') ?? '',
    };
    for (const [k, v] of Object.entries(values)) if (v) p.set(k, v);
    router.replace(`/employer/${org.id}/applicants${p.size ? `?${p.toString()}` : ''}` as Route);
  };
  const total = Object.entries(counts ?? {})
    .filter(([k]) => !INACTIVE.has(k))
    .reduce((a, [, v]) => a + v, 0);
  const href = (id: string) => `/employer/${org.id}/applicants/${id}` as Route;
  const rows = list.data?.filter((a) => status || view === 'board' || !INACTIVE.has(a.status));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">{readAll ? 'Applicants' : 'Assigned to you'}</h2>
          <p className="text-sm text-muted-foreground">
            {readAll
              ? 'Move people through screening, interviews and hiring, and hand them to teammates.'
              : 'Applicants your team handed to you, and interviews you run.'}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {readAll ? (
            <button
              type="button"
              aria-pressed={mine}
              onClick={() => go({ assigned: mine ? '' : 'me' })}
              className={cn(
                'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
                mine
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border bg-surface hover:bg-muted',
              )}
            >
              Assigned to me
              {list.meta?.assignedToMe ? (
                <span className="ml-1.5 rounded-full bg-primary px-1.5 text-xs text-primary-foreground">
                  {list.meta.assignedToMe}
                </span>
              ) : null}
            </button>
          ) : null}
          <button
            type="button"
            aria-pressed={passedOnly}
            onClick={() => go({ screening: passedOnly ? '' : 'passed' })}
            className={cn(
              'rounded-lg border px-3 py-2 text-sm font-medium transition-colors',
              passedOnly
                ? 'border-primary bg-primary-soft text-primary'
                : 'border-border bg-surface hover:bg-muted',
            )}
          >
            Meets must-haves
          </button>
          {jobs.data ? (
            <Select
              aria-label="Job"
              className="sm:w-64"
              value={jobId}
              onChange={(e) => go({ jobId: e.target.value })}
            >
              <option value="">All jobs</option>
              {jobs.data.map((j) => (
                <option key={j.id} value={j.id}>
                  {j.title}
                  {j.applicants ? ` (${j.applicants})` : ''}
                </option>
              ))}
            </Select>
          ) : null}
          <div
            role="group"
            aria-label="View"
            className="inline-flex rounded-lg border border-border bg-surface p-0.5"
          >
            {(['list', 'board'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={view === v}
                onClick={() => go({ view: v === 'board' ? 'board' : '', status: '' })}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium capitalize transition-colors',
                  view === v ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                )}
              >
                {v}
              </button>
            ))}
          </div>
        </div>
      </div>

      {view === 'list' ? (
        <div role="tablist" aria-label="Stage" className="flex gap-2 overflow-x-auto pb-1">
          {FILTERS.map((f) => {
            const n = f ? (counts?.[f] ?? 0) : total;
            if (f && !n && status !== f && INACTIVE.has(f)) return null;
            return (
              <button
                key={f || 'all'}
                type="button"
                role="tab"
                aria-selected={status === f}
                onClick={() => go({ status: f })}
                className={cn(
                  'shrink-0 rounded-full border px-3 py-1 text-sm transition-colors',
                  status === f
                    ? 'border-primary bg-primary text-primary-foreground'
                    : 'border-border bg-surface text-muted-foreground hover:text-foreground',
                )}
              >
                {f ? EMPLOYER_APPLICATION_STATUS_LABELS[f] : 'All active'}
                <span className="ml-1.5 tabular-nums opacity-80">{n}</span>
              </button>
            );
          })}
        </div>
      ) : null}

      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <div className="space-y-2" aria-label="Loading">
          {[0, 1, 2].map((i) => (
            <div key={i} className="h-20 animate-pulse rounded-xl bg-muted" />
          ))}
        </div>
      ) : null}
      {rows?.length === 0 ? (
        <Card>
          <div className="py-8 text-center">
            <p className="text-3xl" aria-hidden>
              📭
            </p>
            <p className="mt-2 font-medium">
              {mine ? 'Nothing is assigned to you right now' : 'No applicants here yet'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              {mine
                ? 'When a teammate hands you an applicant or an interview, it shows up here.'
                : 'When job seekers apply to your live jobs, they appear here.'}
            </p>
            {!mine && can(O.CANDIDATES_SEARCH) ? (
              <Link
                href={`/employer/${org.id}/candidates` as Route}
                className={`${buttonVariants({ variant: 'outline' })} mt-4`}
              >
                Find candidates near you
              </Link>
            ) : null}
          </div>
        </Card>
      ) : null}

      {rows?.length && view === 'list' ? (
        <Card>
          <ul className="-my-3 divide-y divide-border">
            {rows.map((a) => (
              <li key={a.id}>
                <Link
                  href={href(a.id)}
                  className="group -mx-2 flex items-center gap-4 rounded-lg px-2 py-3 transition-colors hover:bg-muted"
                >
                  <Avatar name={a.candidate.fullName} />
                  <span className="min-w-0 flex-1 space-y-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-medium group-hover:text-primary">
                        {a.candidate.fullName}
                      </span>
                      <ApplicationStatusBadge status={a.status} employer />
                    </span>
                    <span className="block truncate text-sm text-muted-foreground">
                      {a.candidate.headline ?? 'No headline'}
                      {a.candidate.area ? ` · ${a.candidate.area}` : ''} ·{' '}
                      {experienceLabel(a.candidate.totalExperienceMonths)}
                    </span>
                    <span className="block truncate text-xs text-muted-foreground">
                      {jobId ? '' : `${a.job.title} · `}applied {ago(a.submittedAt)}
                      {a.hasResume ? ' · resume' : ''}
                      {a.candidate.skills.length ? ` · ${a.candidate.skills.join(', ')}` : ''}
                    </span>
                    <Chips a={a} />
                  </span>
                  <span className="hidden w-40 shrink-0 md:block">
                    <PipelineTracker status={a.status} reached={a.status} employer compact />
                  </span>
                  {a.matchScore !== null ? (
                    <span className="w-14 shrink-0 text-right">
                      <span className="block text-lg font-semibold text-primary tabular-nums">
                        {a.matchScore}%
                      </span>
                      <span className="block text-xs text-muted-foreground">match</span>
                    </span>
                  ) : null}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {rows?.length && view === 'board' ? (
        <div className="-mx-4 overflow-x-auto px-4 pb-2">
          <div className="grid min-w-[64rem] grid-cols-7 gap-3">
            {COLUMNS.map((col) => {
              const cards = rows.filter((a) => a.status === col);
              return (
                <section
                  key={col}
                  aria-label={EMPLOYER_APPLICATION_STATUS_LABELS[col]}
                  className="flex min-h-40 flex-col rounded-xl bg-muted/70 p-2"
                >
                  <h3 className="flex items-center justify-between px-1 pb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
                    {EMPLOYER_APPLICATION_STATUS_LABELS[col]}
                    <span className="rounded-full bg-surface px-1.5 tabular-nums">
                      {cards.length}
                    </span>
                  </h3>
                  <ul className="space-y-2">
                    {cards.map((a) => (
                      <li key={a.id}>
                        <Link
                          href={href(a.id)}
                          className="block space-y-2 rounded-lg border border-border bg-surface p-3 shadow-sm transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md"
                        >
                          <span className="flex items-center gap-2">
                            <Avatar name={a.candidate.fullName} className="size-7 text-xs" />
                            <span className="min-w-0">
                              <span className="block truncate text-sm font-medium">
                                {a.candidate.fullName}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground">
                                {a.job.title}
                              </span>
                            </span>
                          </span>
                          {a.matchScore !== null ? (
                            <span className="block text-xs font-medium text-primary">
                              {a.matchScore}% match
                            </span>
                          ) : null}
                          <Chips a={a} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </section>
              );
            })}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Rejected, declined and withdrawn applicants are in the list view.
          </p>
        </div>
      ) : null}
    </div>
  );
}
