'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Textarea, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { VerificationBadge } from '../../../components/verification-badge';
import { ApiError, api } from '../../../lib/api-client';
import { type EmployerJob, areaName, formatSalary } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';
import { useAdminOverview } from './admin-shell';

type ReviewJob = EmployerJob & {
  organization: { id: string; name: string; slug: string; verification: string };
};
type Status = 'pending_approval' | 'published' | 'rejected';

const TABS: { status: Status; label: string; empty: string }[] = [
  { status: 'pending_approval', label: 'Waiting', empty: 'No jobs are waiting for approval.' },
  { status: 'published', label: 'Live', empty: 'No live jobs match.' },
  { status: 'rejected', label: 'Declined', empty: 'No declined jobs match.' },
];

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB') : '');

/** Review jobs: approve or decline the queue, and take down live jobs that break the rules. */
export function JobReviews() {
  const params = useSearchParams();
  const router = useRouter();
  const status = (TABS.find((t) => t.status === params.get('status'))?.status ??
    'pending_approval') as Status;
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const jobs = useApi<ReviewJob[]>(
    `/admin/jobs?status=${status}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const tab = TABS.find((t) => t.status === status)!;

  const done = (text: string) => {
    setMessage({ tone: 'success', text });
    jobs.reload();
    overview.reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div role="tablist" aria-label="Job status" className="flex gap-1 rounded-lg bg-muted p-1">
          {TABS.map((t) => (
            <button
              key={t.status}
              role="tab"
              type="button"
              aria-selected={t.status === status}
              onClick={() => {
                setMessage(null);
                router.replace(`/admin/jobs?status=${t.status}` as Route);
              }}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                t.status === status
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              {t.status === 'pending_approval' && overview.data.jobs?.pending
                ? ` (${overview.data.jobs.pending})`
                : ''}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Input
            aria-label="Search jobs"
            placeholder="Job title or employer"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>
      {status === 'pending_approval' ? (
        <p className="text-sm text-muted-foreground">
          Jobs from employers without the Business Verified badge wait here and are not shown in
          search until approved. Check the job is real, legal and clearly described.
        </p>
      ) : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {jobs.error ? <Alert tone="danger">{jobs.error.message}</Alert> : null}
      {!jobs.data && !jobs.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {jobs.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">{tab.empty}</p>
        </Card>
      ) : null}
      <ul className="space-y-4">
        {jobs.data?.map((job) => (
          <li key={job.id}>
            <JobReviewCard
              job={job}
              onDone={done}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function JobReviewCard({
  job,
  onDone,
  onError,
}: {
  job: ReviewJob;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [open, setOpen] = useState(job.status === 'pending_approval');
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const live = job.status === 'published';

  const decide = async (decision: 'approved' | 'rejected') => {
    setPending(true);
    try {
      await api(`/admin/jobs/${job.id}/decision`, {
        body: { decision, reason: decision === 'rejected' ? reason : undefined },
      });
      onDone(
        decision === 'approved'
          ? `"${job.title}" is approved and now live.`
          : live
            ? `"${job.title}" was taken down. The employer sees your reason.`
            : `"${job.title}" was declined. The employer sees your reason.`,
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
          <h3 className="text-base font-semibold">{job.title}</h3>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Link href={`/companies/${job.organization.slug}` as Route} className="hover:underline">
              {job.organization.name}
            </Link>
            <VerificationBadge
              status={
                job.organization.verification as 'unverified' | 'pending' | 'verified' | 'rejected'
              }
            />
          </p>
          <p className="text-sm text-muted-foreground">
            {job.branch ? `${job.branch.name}, ${areaName(job.branch.location)}` : 'Remote'} ·{' '}
            {LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType]}
            {salary ? ` · ${salary}` : ''}
            {job.category ? ` · ${job.category.name}` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {live
              ? `Live since ${day(job.publishedAt)} · closes ${day(job.expiresAt)}`
              : `Updated ${day(job.updatedAt)}`}
          </p>
        </div>
        {job.status === 'rejected' ? <Badge tone="danger">Declined</Badge> : null}
        {live ? <Badge tone="success">Live</Badge> : null}
        {job.status === 'pending_approval' ? <Badge tone="warning">Waiting</Badge> : null}
      </div>

      {job.moderationReason ? (
        <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-danger">
          Reason given: {job.moderationReason}
        </p>
      ) : null}

      <button
        type="button"
        className="mt-3 text-sm font-medium text-primary hover:underline"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        {open ? 'Hide details' : 'Show details'}
      </button>
      {open ? (
        <div className="mt-3 space-y-3 text-sm">
          <p className="whitespace-pre-line">{job.description}</p>
          {job.requiredSkills.length ? (
            <p>
              <span className="text-muted-foreground">Required skills: </span>
              {job.requiredSkills.map((s) => s.name).join(', ')}
            </p>
          ) : null}
          {job.benefits.length ? (
            <p>
              <span className="text-muted-foreground">Benefits: </span>
              {job.benefits.join(', ')}
            </p>
          ) : null}
          {live ? (
            <Link href={`/jobs/${job.id}` as Route} className="text-primary hover:underline">
              Open the public job page
            </Link>
          ) : null}
        </div>
      ) : null}

      {job.status !== 'rejected' ? (
        <div className="mt-4 border-t border-border pt-4">
          {declining ? (
            <div className="space-y-3">
              <Field
                id={`reason-${job.id}`}
                label={live ? 'Why is this job being taken down?' : 'Why is this job declined?'}
                hint="The employer sees this, so say what to fix."
              >
                <Textarea
                  id={`reason-${job.id}`}
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={pending || reason.trim().length < 3}
                  onClick={() => void decide('rejected')}
                >
                  {live ? 'Take down' : 'Decline'}
                </Button>
                <Button variant="ghost" onClick={() => setDeclining(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {job.status === 'pending_approval' ? (
                <Button disabled={pending} onClick={() => void decide('approved')}>
                  Approve and publish
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setDeclining(true)}>
                {live ? 'Take down' : 'Decline'}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
