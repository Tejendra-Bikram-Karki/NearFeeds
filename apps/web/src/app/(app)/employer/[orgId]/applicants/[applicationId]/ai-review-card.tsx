'use client';

import { AI_VERDICT_LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '../../../../../../lib/api-client';
import type { AiReview } from '../../../../../../lib/types';

const TONE: Record<AiReview['verdict'], string> = {
  strong: 'bg-success-soft text-success',
  good: 'bg-primary-soft text-primary',
  possible: 'bg-warning-soft text-warning',
  weak: 'bg-muted text-muted-foreground',
};

/**
 * AI evaluation of an applicant (Gemini). Only anonymised facts are sent, so
 * the card says so; the result is a second opinion, never a decision.
 */
export function AiReviewCard({
  orgId,
  applicationId,
  review,
  available,
  enabled,
  onReviewed,
}: {
  orgId: string;
  applicationId: string;
  review: AiReview | null;
  available: boolean;
  enabled: boolean;
  onReviewed: (review: AiReview) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: AiReview }>(
        `/orgs/${orgId}/applications/${applicationId}/ai-review`,
        { body: {} },
      );
      onReviewed(res.data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not reach the AI. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="AI evaluation">
      <div className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {review ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="text-3xl font-semibold text-primary tabular-nums">
                {review.score}
                <span className="text-base text-muted-foreground">/100</span>
              </span>
              <span
                className={`rounded-full px-2.5 py-1 text-xs font-semibold ${TONE[review.verdict]}`}
              >
                {AI_VERDICT_LABELS[review.verdict]}
              </span>
            </div>
            <p className="text-sm">{review.summary}</p>
            <div className="grid gap-4 sm:grid-cols-2">
              {review.strengths.length ? (
                <div>
                  <h4 className="text-xs font-semibold tracking-wide text-success uppercase">
                    Strengths
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-sm">
                    {review.strengths.map((s) => (
                      <li key={s} className="flex gap-2">
                        <span aria-hidden className="text-success">
                          ✓
                        </span>
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
              {review.gaps.length ? (
                <div>
                  <h4 className="text-xs font-semibold tracking-wide text-warning uppercase">
                    Gaps to check
                  </h4>
                  <ul className="mt-1.5 space-y-1 text-sm">
                    {review.gaps.map((s) => (
                      <li key={s} className="flex gap-2">
                        <span aria-hidden className="text-warning">
                          !
                        </span>
                        {s}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </div>
            {review.questions.length ? (
              <div className="rounded-lg bg-muted p-3">
                <h4 className="text-xs font-semibold text-muted-foreground">
                  Questions to ask in the interview
                </h4>
                <ol className="mt-1.5 list-decimal space-y-1 pl-5 text-sm">
                  {review.questions.map((q) => (
                    <li key={q}>{q}</li>
                  ))}
                </ol>
              </div>
            ) : null}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-muted-foreground">
                {new Date(review.reviewedAt).toLocaleDateString('en-GB')} · {review.model}
              </p>
              {available && enabled ? (
                <Button variant="ghost" size="sm" onClick={run} disabled={busy}>
                  {busy ? 'Evaluating...' : 'Evaluate again'}
                </Button>
              ) : null}
            </div>
          </>
        ) : available && !enabled ? (
          <p className="text-sm text-muted-foreground">
            AI evaluation is off for your organization. An admin can turn it on in{' '}
            <Link href={`/employer/${orgId}#ai` as Route} className="font-medium underline">
              employer settings
            </Link>
            .
          </p>
        ) : available ? (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Get a quick fit score, strengths, gaps and interview questions for this job.
            </p>
            <Button onClick={run} disabled={busy}>
              {busy ? 'Evaluating...' : '✨ Evaluate with AI'}
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            AI evaluation is not set up on this server yet.
          </p>
        )}
        <p className="text-xs text-muted-foreground">
          Free Gemini AI. Only anonymised facts are sent: skills, job titles, experience, education
          and yes/no or number answers. No name, contact details, photo or notes. AI can be wrong,
          so use it as a second opinion and decide yourself.
        </p>
      </div>
    </Card>
  );
}
