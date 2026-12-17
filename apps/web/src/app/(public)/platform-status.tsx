import { Badge } from '@nearfeeds/ui';
import { fetchPlatformStatus } from '@/lib/api-status';

const LABELS = {
  ok: { tone: 'success', text: 'All systems running' },
  degraded: { tone: 'warning', text: 'Running, background jobs delayed' },
  down: { tone: 'danger', text: 'Service disruption' },
} as const;

/**
 * Server component: shows live API readiness in the footer. Visitors only see
 * good news here; when the API can't be reached the page's own empty states
 * explain it, so this badge stays out of the way instead of alarming people.
 */
export async function PlatformStatus() {
  const status = await fetchPlatformStatus(process.env['API_INTERNAL_URL']);
  if (status.state === 'unreachable') return null;
  const label = LABELS[status.state];
  return (
    <Badge tone={label.tone} role="status" aria-live="polite">
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {label.text}
    </Badge>
  );
}
