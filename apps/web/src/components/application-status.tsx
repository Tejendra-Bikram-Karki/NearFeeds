import { APPLICATION_STATUS_LABELS, type ApplicationStatus } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';

const TONE: Record<ApplicationStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  submitted: 'success',
  reviewing: 'warning',
  shortlisted: 'success',
  rejected: 'danger',
  hired: 'success',
  withdrawn: 'neutral',
};

export function ApplicationStatusBadge({ status }: { status: string }) {
  const key = status as ApplicationStatus;
  return <Badge tone={TONE[key] ?? 'neutral'}>{APPLICATION_STATUS_LABELS[key] ?? status}</Badge>;
}
