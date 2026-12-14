import { LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { formatDistance, formatSalary, type JobCard } from '../lib/types';

/** One job in a list: title, employer, place, pay and (signed in) the match. */
export function JobCardView({ job }: { job: JobCard }) {
  const salary = formatSalary(job.salaryMin, job.salaryMax);
  const distance = formatDistance(job.distanceKm);
  return (
    <article className="rounded-lg border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="font-semibold">
            <Link href={`/jobs/${job.id}` as Route} className="hover:underline">
              {job.title}
            </Link>
          </h3>
          <p className="text-sm">
            {job.organization.name}
            {job.organization.verification === 'verified' ? (
              <span className="ml-2 text-xs text-success">Business Verified</span>
            ) : null}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            {[job.area, distance].filter(Boolean).join(' · ')}
          </p>
        </div>
        {job.match ? (
          <div className="text-right">
            <p className="text-lg font-semibold text-primary">{job.match.score}%</p>
            <p className="text-xs text-muted-foreground">match</p>
          </div>
        ) : null}
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Badge>
          {LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType]}
        </Badge>
        <Badge>{LABELS.workMode[job.workMode as keyof typeof LABELS.workMode]}</Badge>
        {job.category ? <Badge>{job.category.name}</Badge> : null}
        {salary ? <Badge tone="success">{salary}</Badge> : null}
      </div>
      {job.match?.reasons.length ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {job.match.reasons.slice(0, 2).join(' · ')}
        </p>
      ) : null}
    </article>
  );
}
