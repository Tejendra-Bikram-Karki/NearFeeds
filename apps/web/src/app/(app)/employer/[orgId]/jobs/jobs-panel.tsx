'use client';

import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { type EmployerJob, areaName } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';
import { JobStatus } from './job-status';

export function JobsPanel() {
  const { org, can, readOnly } = useOrg();
  const jobs = useApi<EmployerJob[]>(`/orgs/${org.id}/jobs`);
  return (
    <div className="space-y-6">
      {org.verification !== 'verified' ? (
        <Alert>
          Jobs from organizations without the Business Verified badge are checked by NearFeeds
          before they go live, usually within a working day.{' '}
          <Link href={`/employer/${org.id}/verification` as Route} className="underline">
            Get verified
          </Link>{' '}
          to publish straight away.
        </Alert>
      ) : null}
      <Card
        title="Jobs"
        actions={
          can(O.JOBS_WRITE) && !readOnly ? (
            <Link
              href={`/employer/${org.id}/jobs/new` as Route}
              className={buttonVariants({ size: 'sm' })}
            >
              Post a job
            </Link>
          ) : null
        }
      >
        {jobs.error ? <Alert tone="danger">{jobs.error.message}</Alert> : null}
        {jobs.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">No jobs yet. Post your first one.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {jobs.data?.map((job) => (
            <li key={job.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="text-sm">
                <Link
                  href={`/employer/${org.id}/jobs/${job.id}` as Route}
                  className="font-medium hover:underline"
                >
                  {job.title}
                </Link>
                <p className="text-muted-foreground">
                  {job.workMode === 'remote'
                    ? 'Remote'
                    : job.branch
                      ? `${job.branch.name}, ${areaName(job.branch.location)}`
                      : ''}
                  {job.expiresAt && job.displayStatus === 'published'
                    ? ` · closes ${new Date(job.expiresAt).toLocaleDateString('en-GB')}`
                    : ''}
                </p>
                {job.displayStatus === 'pending_approval' ? (
                  <p className="mt-1 text-warning">
                    Not shown in search yet. NearFeeds checks it first, usually within a working
                    day.
                  </p>
                ) : null}
                {job.displayStatus === 'rejected' && job.moderationReason ? (
                  <p className="mt-1 text-danger">Not approved: {job.moderationReason}</p>
                ) : null}
              </div>
              <div className="flex flex-col items-end gap-1">
                <JobStatus status={job.displayStatus} />
                {job.applicants ? (
                  <Link
                    href={`/employer/${org.id}/applicants?jobId=${job.id}` as Route}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    {job.applicants} {job.applicants === 1 ? 'applicant' : 'applicants'}
                    {job.newApplicants ? ` · ${job.newApplicants} new` : ''}
                  </Link>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
