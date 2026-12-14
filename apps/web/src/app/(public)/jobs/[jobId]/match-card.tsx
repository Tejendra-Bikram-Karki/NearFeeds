'use client';

import { Button, Card } from '@nearfeeds/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { MISSING_LABEL } from '../../../../lib/types';

interface Match {
  score: number;
  reasons: string[];
  missing: string[];
  distanceKm: number | null;
  missingLocation: boolean;
}

const MISSING: Record<string, string> = {
  ...MISSING_LABEL,
  experience: 'Add your work experience',
  education: 'Add your education',
  salary: 'Set your expected salary',
  category: 'Choose the job categories you want',
};

/** The signed-in seeker's match for this job, with what would raise it. */
export function MatchCard({ jobId }: { jobId: string }) {
  const [state, setState] = useState<
    { kind: 'loading' } | { kind: 'anon' } | { kind: 'none' } | { kind: 'match'; match: Match }
  >({
    kind: 'loading',
  });

  useEffect(() => {
    api<{ data: Match | null }>(`/jobs/${jobId}/match`).then(
      (res) => setState(res.data ? { kind: 'match', match: res.data } : { kind: 'none' }),
      (e: unknown) =>
        setState(e instanceof ApiError && e.status === 401 ? { kind: 'anon' } : { kind: 'none' }),
    );
  }, [jobId]);

  return (
    <Card title="Your match">
      {state.kind === 'loading' ? (
        <p className="text-sm text-muted-foreground">Checking...</p>
      ) : null}
      {state.kind === 'anon' ? (
        <p className="text-sm">
          <Link href={`/login?next=/jobs/${jobId}`} className="font-medium underline">
            Log in
          </Link>{' '}
          to see how well this job fits your profile.
        </p>
      ) : null}
      {state.kind === 'none' ? (
        <p className="text-sm">
          <Link href="/profile" className="font-medium underline">
            Build your profile
          </Link>{' '}
          to see your match.
        </p>
      ) : null}
      {state.kind === 'match' ? (
        <div className="space-y-3 text-sm">
          <p className="text-3xl font-semibold text-primary">{state.match.score}%</p>
          {state.match.distanceKm !== null ? (
            <p>{state.match.distanceKm} km from your profile location</p>
          ) : null}
          {state.match.reasons.length ? (
            <ul className="space-y-1">
              {state.match.reasons.map((r) => (
                <li key={r}>✓ {r}</li>
              ))}
            </ul>
          ) : null}
          {state.match.missing.length ? (
            <div>
              <p className="font-medium">To improve it</p>
              <ul className="mt-1 space-y-1 text-muted-foreground">
                {state.match.missing.map((m) => (
                  <li key={m}>• {MISSING[m] ?? m}</li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      ) : null}
      <Button className="mt-4 w-full" disabled>
        Applying opens in the next release
      </Button>
    </Card>
  );
}
