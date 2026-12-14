import {
  APPLICATION_STATUS_LABELS,
  type ApplicationStatus,
  EMPLOYER_APPLICATION_STATUS_LABELS,
} from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';

const TONE: Record<ApplicationStatus, 'neutral' | 'success' | 'warning' | 'danger'> = {
  submitted: 'success',
  reviewing: 'warning',
  shortlisted: 'success',
  rejected: 'danger',
  hired: 'success',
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
  return <Badge tone={TONE[key] ?? 'neutral'}>{labels[key] ?? status}</Badge>;
}
