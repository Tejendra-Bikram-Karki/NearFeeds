import { LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';

const TONE = {
  unverified: 'neutral',
  pending: 'warning',
  verified: 'success',
  rejected: 'danger',
} as const;

export function VerificationBadge({ status }: { status: keyof typeof TONE }) {
  return <Badge tone={TONE[status]}>{LABELS.verification[status]}</Badge>;
}
