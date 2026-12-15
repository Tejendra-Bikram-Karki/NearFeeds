'use client';

import { Alert, Card } from '@nearfeeds/ui';
import { useState } from 'react';
import { Switch } from '../../../../components/switch';
import { ApiError, api } from '../../../../lib/api-client';
import { useOrg } from './org-shell';

/** Opt-in switch for AI applicant evaluation. Off by default. */
export function AiSettingsCard() {
  const { org, reload, readOnly } = useOrg();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggle = async (next: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api(`/orgs/${org.id}`, { method: 'PATCH', body: { aiReviewEnabled: next } });
      reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section id="ai">
      <Card title="AI applicant evaluation">
        <div className="space-y-3">
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <div className="flex items-start gap-3">
            <Switch
              id="ai-review-switch"
              checked={org.aiReviewEnabled}
              disabled={busy || readOnly}
              onChange={(next) => void toggle(next)}
              aria-labelledby="ai-review-label"
              aria-describedby="ai-review-hint"
            />
            <div>
              <p id="ai-review-label" className="text-sm font-medium">
                {org.aiReviewEnabled ? 'On' : 'Off'}: let your team evaluate applicants with AI
              </p>
              <p id="ai-review-hint" className="mt-1 text-sm text-muted-foreground">
                Adds an &ldquo;Evaluate with AI&rdquo; button to each applicant: a fit score,
                strengths, gaps and interview questions from free Gemini AI. Only anonymised facts
                are sent (skills, job titles, experience, education and yes/no or number answers),
                never names, contact details, photos or notes. Turning it off also hides past
                results.
              </p>
            </div>
          </div>
        </div>
      </Card>
    </section>
  );
}
