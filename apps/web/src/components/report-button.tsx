'use client';

import { Icon } from '@/components/icon';
import {
  ERROR_CODES,
  REPORT_REASONS,
  REPORT_REASON_LABELS,
  type ReportReason,
  type ReportTarget,
} from '@nearfeeds/constants';
import { Button, Field, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '../lib/api-client';

/**
 * "Report" for a job, listing, organization or person. Reports from several
 * people pause a job or listing until NearFeeds checks it (SRS 37).
 */
export function ReportButton({
  targetType,
  targetId,
  label = 'Report',
}: {
  targetType: ReportTarget;
  targetId: string;
  label?: string;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReason | ''>('');
  const [details, setDetails] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent' | 'login'>('idle');
  const [error, setError] = useState<string | null>(null);

  if (state === 'sent') {
    return (
      <p role="status" className="text-sm text-muted-foreground">
        Thanks. NearFeeds will look at it.
      </p>
    );
  }
  if (state === 'login') {
    return (
      <p className="text-sm">
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}` as Route}
          className="text-primary underline"
        >
          Log in
        </Link>{' '}
        to report this.
      </p>
    );
  }
  if (!open) {
    return (
      <button
        type="button"
        className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-danger"
        onClick={() => setOpen(true)}
      >
        <Icon name="flag" /> {label}
      </button>
    );
  }

  const send = async () => {
    if (!reason) return;
    setState('sending');
    setError(null);
    try {
      await api('/reports', {
        body: { targetType, targetId, reason, details: details.trim() || undefined },
      });
      setState('sent');
    } catch (e) {
      if (e instanceof ApiError && e.code === ERROR_CODES.UNAUTHENTICATED) {
        setState('login');
        return;
      }
      setError(e instanceof ApiError ? e.message : 'Could not send the report.');
      setState('idle');
    }
  };

  return (
    <div className="space-y-3 rounded-xl border border-border bg-surface p-4 text-sm">
      <Field id={`report-${targetId}`} label="What is wrong?">
        <Select
          id={`report-${targetId}`}
          value={reason}
          onChange={(e) => setReason(e.target.value as ReportReason)}
        >
          <option value="">Choose a reason</option>
          {REPORT_REASONS.map((r) => (
            <option key={r} value={r}>
              {REPORT_REASON_LABELS[r]}
            </option>
          ))}
        </Select>
      </Field>
      <Field id={`report-details-${targetId}`} label="Anything else? (optional)">
        <Textarea
          id={`report-details-${targetId}`}
          rows={2}
          maxLength={1000}
          value={details}
          onChange={(e) => setDetails(e.target.value)}
        />
      </Field>
      {error ? <p className="text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button size="sm" disabled={!reason || state === 'sending'} onClick={() => void send()}>
          Send report
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
