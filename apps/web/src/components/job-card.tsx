import { LABELS } from '@nearfeeds/constants';
import { Badge, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { SaveJobButton } from './save-job-button';
import { formatDistance, formatSalary, initials, type JobCard } from '../lib/types';

/** A company's initials on a soft tile, used until employers can upload logos. */
export function CompanyMark({ name, className }: { name: string; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary-soft to-primary/15 font-semibold text-primary',
        className ?? 'size-11 text-sm',
      )}
    >
      {initials(name)}
    </span>
  );
}

/** One job in a list: title, employer, place, pay and (signed in) the match. */
export function JobCardView({
  job,
  onSavedChange,
}: {
  job: JobCard;
  onSavedChange?: (saved: boolean) => void;
}) {
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const distance = formatDistance(job.distanceKm);
  return (
    <article
      className={`group relative rounded-xl border bg-surface p-4 transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5 ${job.boost === 'premium' ? 'border-accent/60 ring-1 ring-accent/30' : 'border-border'}`}
    >
      {job.boost ? (
        <span className="absolute -top-2.5 right-4 rounded-full bg-accent px-2 py-0.5 text-[11px] font-semibold text-accent-foreground shadow-sm">
          {job.boost === 'premium' ? 'Premium' : 'Featured'}
        </span>
      ) : null}
      <div className="flex items-start gap-3">
        <CompanyMark name={job.organization.name} />
        <div className="min-w-0 flex-1">
          <h3 className="font-semibold group-hover:text-primary">
            {/* The link covers the whole card. */}
            <Link
              href={`/jobs/${job.id}` as Route}
              className="after:absolute after:inset-0 after:rounded-xl"
            >
              {job.title}
            </Link>
          </h3>
          <p className="flex flex-wrap items-center gap-x-2 text-sm">
            {job.organization.name}
            {job.organization.verification === 'verified' ? (
              <span className="inline-flex items-center gap-1 text-xs font-medium text-success">
                <svg aria-hidden viewBox="0 0 20 20" className="size-3.5" fill="currentColor">
                  <path d="M10 1.5 12.2 3l2.6-.2.9 2.5 2.2 1.4-.8 2.5.8 2.5-2.2 1.4-.9 2.5-2.6-.2L10 18.5 7.8 17l-2.6.2-.9-2.5L2.1 13.3l.8-2.5-.8-2.5 2.2-1.4.9-2.5 2.6.2L10 1.5Zm-1.2 11.3 5-5-1.1-1-3.9 3.9-1.9-1.9-1 1 2.9 3Z" />
                </svg>
                Verified
              </span>
            ) : null}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-sm text-muted-foreground">
            {job.area ? <span>{job.area}</span> : null}
            {distance ? (
              <span className="inline-flex items-center gap-1 font-medium text-foreground">
                <span aria-hidden>📍</span>
                {distance}
              </span>
            ) : null}
          </p>
        </div>
        {job.match ? (
          <div className="shrink-0 rounded-lg bg-primary-soft px-2.5 py-1.5 text-center">
            <p className="text-lg leading-none font-bold text-primary tabular-nums">
              {job.match.score}%
            </p>
            <p className="mt-0.5 text-[0.65rem] font-medium text-primary/80 uppercase">match</p>
          </div>
        ) : null}
        <SaveJobButton jobId={job.id} className="-mt-1 -mr-1" onChange={onSavedChange} />
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {salary ? <Badge tone="success">{salary}</Badge> : null}
        <Badge>
          {LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType]}
        </Badge>
        <Badge>{LABELS.workMode[job.workMode as keyof typeof LABELS.workMode]}</Badge>
        {job.category ? <Badge>{job.category.name}</Badge> : null}
        {job.sourceName ? <Badge tone="info">via {job.sourceName}</Badge> : null}
      </div>
      {job.match?.reasons.length ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {job.match.reasons.slice(0, 2).join(' · ')}
        </p>
      ) : null}
    </article>
  );
}
