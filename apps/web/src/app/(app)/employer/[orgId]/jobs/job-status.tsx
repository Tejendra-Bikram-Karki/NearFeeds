import { JOB_STATUS_LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';

const TONE = {
  draft: 'neutral',
  pending_approval: 'warning',
  published: 'success',
  paused: 'neutral',
  closed: 'neutral',
  rejected: 'danger',
  expired: 'warning',
  awaiting_payment: 'warning',
  removed: 'danger',
} as const;

export function JobStatus({ status }: { status: string }) {
  const key = status as keyof typeof TONE;
  return <Badge tone={TONE[key] ?? 'neutral'}>{JOB_STATUS_LABELS[key] ?? status}</Badge>;
}
