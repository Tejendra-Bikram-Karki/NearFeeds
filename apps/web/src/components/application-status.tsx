import {
  APPLICATION_PIPELINE_STEPS,
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  EMPLOYER_APPLICATION_STATUS_LABELS,
} from '@nearfeeds/constants';
import { Badge, cn } from '@nearfeeds/ui';

const TONE: Record<ApplicationStatus, 'neutral' | 'success' | 'warning' | 'danger' | 'info'> = {
  submitted: 'info',
  screening: 'warning',
  shortlisted: 'info',
  interview_scheduled: 'info',
  interviewed: 'info',
  on_hold: 'neutral',
  hired: 'success',
  declined: 'neutral',
  rejected: 'danger',
  withdrawn: 'neutral',
};

/** Status badge; employers see "New" where candidates see "Sent". */
export function ApplicationStatusBadge({
  status,
  employer = false,
}: {
  status: string;
  employer?: boolean;
}) {
  const key = status as ApplicationStatus;
  const labels = employer ? EMPLOYER_APPLICATION_STATUS_LABELS : APPLICATION_STATUS_LABELS;
  return (
    <Badge tone={TONE[key] ?? 'neutral'}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {labels[key] ?? status}
    </Badge>
  );
}

/** Statuses that leave the main path, and the step they leave from. */
const OFF_PATH: Partial<Record<ApplicationStatus, 'stopped' | 'paused'>> = {
  on_hold: 'paused',
  declined: 'stopped',
  rejected: 'stopped',
  withdrawn: 'stopped',
};

/**
 * Step-by-step tracker: Applied, Screening, Shortlisted, Interview, Interviewed, Hired.
 * When an application leaves the path (on hold, rejected...), the furthest step reached
 * is marked with the reason. `reached` is the furthest main-path status from history.
 */
export function PipelineTracker({
  status,
  reached,
  employer = false,
  compact = false,
}: {
  status: string;
  reached?: string | null;
  employer?: boolean;
  compact?: boolean;
}) {
  const key = status as ApplicationStatus;
  const off = OFF_PATH[key];
  const steps = APPLICATION_PIPELINE_STEPS as readonly string[];
  const labels = employer ? EMPLOYER_APPLICATION_STATUS_LABELS : APPLICATION_STATUS_LABELS;
  const stepLabel = (s: string) =>
    s === 'submitted'
      ? 'Applied'
      : s === 'interview_scheduled'
        ? 'Interview'
        : labels[s as ApplicationStatus];
  const current = off ? Math.max(steps.indexOf(reached ?? 'submitted'), 0) : steps.indexOf(key);

  return (
    <ol
      aria-label="Application progress"
      className={cn('flex w-full items-start', compact ? 'gap-0.5' : 'gap-1')}
    >
      {steps.map((s, i) => {
        const done = i < current || (i === current && key === 'hired');
        const here = i === current && key !== 'hired';
        const mark = here && off;
        return (
          <li
            key={s}
            aria-current={here ? 'step' : undefined}
            className="flex min-w-0 flex-1 flex-col gap-1.5"
          >
            <span
              className={cn(
                'h-1.5 rounded-full transition-colors',
                done
                  ? 'bg-primary'
                  : mark === 'stopped'
                    ? 'bg-danger'
                    : mark === 'paused'
                      ? 'bg-warning'
                      : here
                        ? 'bg-primary/60'
                        : 'bg-border',
              )}
            />
            {compact ? null : (
              <span
                className={cn(
                  'truncate text-xs',
                  here || done ? 'font-medium text-foreground' : 'text-muted-foreground',
                )}
              >
                {mark ? labels[key] : stepLabel(s)}
              </span>
            )}
          </li>
        );
      })}
    </ol>
  );
}

/** The furthest main-path status an application reached, from its history. */
export function furthestStep(events: { toStatus: string | null }[] | undefined): string | null {
  const steps = APPLICATION_PIPELINE_STEPS as readonly string[];
  let best = -1;
  for (const e of events ?? []) best = Math.max(best, steps.indexOf(e.toStatus ?? ''));
  return best >= 0 ? steps[best]! : null;
}
