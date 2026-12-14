'use client';

import { EMPLOYER_APPLICATION_STATUS_LABELS } from '@nearfeeds/constants';
import { Alert, Card, Select, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ApplicationStatusBadge } from '../../../../../components/application-status';
import { type EmployerJob, type OrgApplicant, experienceLabel } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';

const FILTERS = [
  '',
  'submitted',
  'reviewing',
  'shortlisted',
  'hired',
  'rejected',
  'withdrawn',
] as const;

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join('');

const ago = (iso: string) => {
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86_400_000);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  return days < 30 ? `${days} days ago` : new Date(iso).toLocaleDateString('en-GB');
};

/** Everyone who applied, filtered by job and pipeline stage. */
export function ApplicantsPanel() {
  const { org } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const jobId = params.get('jobId') ?? '';
  const status = params.get('status') ?? '';
  const jobs = useApi<EmployerJob[]>(`/orgs/${org.id}/jobs`);
  const query = new URLSearchParams({ limit: '100' });
  if (jobId) query.set('jobId', jobId);
  if (status) query.set('status', status);
  const list = useApi<OrgApplicant[], { counts: Record<string, number> }>(
    `/orgs/${org.id}/applications?${query.toString()}`,
  );
  const counts = list.meta?.counts;

  const go = (next: { jobId?: string; status?: string }) => {
    const p = new URLSearchParams();
    const j = next.jobId ?? jobId;
    const s = next.status ?? status;
    if (j) p.set('jobId', j);
    if (s) p.set('status', s);
    router.replace(`/employer/${org.id}/applicants${p.size ? `?${p.toString()}` : ''}` as Route);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Applicants</h2>
          <p className="text-sm text-muted-foreground">
            Open an application to see the profile, contact details and resume the candidate sent.
          </p>
        </div>
        <Select
          aria-label="Job"
          className="sm:w-72"
          value={jobId}
          onChange={(e) => go({ jobId: e.target.value })}
        >
          <option value="">All jobs</option>
          {jobs.data?.map((j) => (
            <option key={j.id} value={j.id}>
              {j.title}
              {j.applicants ? ` (${j.applicants})` : ''}
            </option>
          ))}
        </Select>
      </div>

      <div role="tablist" aria-label="Stage" className="flex flex-wrap gap-2">
        {FILTERS.map((f) => {
          const n = f
            ? (counts?.[f] ?? 0)
            : Object.entries(counts ?? {})
                .filter(([k]) => k !== 'withdrawn')
                .reduce((a, [, v]) => a + v, 0);
          return (
            <button
              key={f || 'all'}
              type="button"
              role="tab"
              aria-selected={status === f}
              onClick={() => go({ status: f })}
              className={cn(
                'rounded-full border px-3 py-1 text-sm',
                status === f
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-surface text-muted-foreground hover:text-foreground',
              )}
            >
              {f ? EMPLOYER_APPLICATION_STATUS_LABELS[f] : 'All active'} · {n}
            </button>
          );
        })}
      </div>

      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {list.data?.length === 0 ? (
        <Card>
          <div className="py-6 text-center">
            <p className="font-medium">No applicants here yet</p>
            <p className="mt-1 text-sm text-muted-foreground">
              When job seekers apply to your live jobs, they appear here.
            </p>
            <Link
              href={`/employer/${org.id}/candidates` as Route}
              className={`${buttonVariants({ variant: 'outline' })} mt-4`}
            >
              Find candidates near you
            </Link>
          </div>
        </Card>
      ) : null}
      {list.data?.length ? (
        <Card>
          <ul className="-my-3 divide-y divide-border">
            {list.data
              .filter((a) => status || a.status !== 'withdrawn')
              .map((a) => (
                <li key={a.id}>
                  <Link
                    href={`/employer/${org.id}/applicants/${a.id}` as Route}
                    className="-mx-2 flex items-center gap-4 rounded-lg px-2 py-3 hover:bg-muted"
                  >
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
                    >
                      {initials(a.candidate.fullName)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="flex flex-wrap items-center gap-2">
                        <span className="font-medium">{a.candidate.fullName}</span>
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
                    </span>
                    {a.matchScore !== null ? (
                      <span className="text-right">
                        <span className="block text-lg font-semibold text-primary">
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
    </div>
  );
}
