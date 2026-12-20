'use client';

import {
  REEL_REPORT_LABELS,
  REEL_REPORT_REASONS,
  type ReelReportReason,
} from '@nearfeeds/constants';
import { Alert, Button, cn } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { Sheet } from '@/components/sheet';

export function ReportSheet({
  reelId,
  onClose,
  onDone,
}: {
  reelId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState<ReelReportReason | null>(null);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    if (!reason) return;
    setBusy(true);
    try {
      await api(`/earn/reels/${reelId}/report`, {
        body: { reason, details: details.trim() || undefined },
      });
      onClose();
      onDone();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send the report.');
      setBusy(false);
    }
  };

  return (
    <Sheet title="Report reel" onClose={onClose}>
      <div className="space-y-3 overflow-y-auto p-5">
        <p className="text-sm text-muted-foreground">
          Reports are private. The person is not told who reported them.
        </p>
        <div role="radiogroup" aria-label="Reason" className="space-y-1.5">
          {REEL_REPORT_REASONS.map((r) => (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={reason === r}
              onClick={() => setReason(r)}
              className={cn(
                'w-full rounded-xl border px-4 py-2.5 text-left text-sm',
                reason === r ? 'border-primary bg-primary-soft' : 'border-border hover:bg-muted',
              )}
            >
              {REEL_REPORT_LABELS[r]}
            </button>
          ))}
        </div>
        <label htmlFor="report-details" className="sr-only">
          Details
        </label>
        <textarea
          id="report-details"
          value={details}
          onChange={(e) => setDetails(e.target.value)}
          maxLength={1000}
          rows={3}
          placeholder="Anything else we should know? (optional)"
          className="w-full rounded-xl border border-border bg-background p-3 text-sm"
        />
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <Button className="w-full" disabled={!reason || busy} onClick={() => void send()}>
          Send report
        </Button>
      </div>
    </Sheet>
  );
}
