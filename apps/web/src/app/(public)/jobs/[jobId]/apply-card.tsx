'use client';

import { COVER_NOTE_MAX } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Textarea, buttonVariants } from '@nearfeeds/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApplicationStatusBadge } from '../../../../components/application-status';
import { ApiError, api } from '../../../../lib/api-client';
import type { CandidateProfile, MyApplication } from '../../../../lib/types';

type State =
  | { kind: 'loading' }
  | { kind: 'anon' }
  | { kind: 'form'; profile: CandidateProfile; previous: MyApplication | null }
  | { kind: 'applied'; application: MyApplication };

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB');

/** Apply to this job, or show the application already sent. */
export function ApplyCard({
  jobId,
  organizationName,
}: {
  jobId: string;
  organizationName: string;
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  useEffect(() => {
    Promise.all([
      api<{ data: MyApplication | null }>(`/jobs/${jobId}/applications/mine`),
      api<{ data: CandidateProfile }>('/candidates/me'),
    ]).then(
      ([mine, profile]) => {
        const app = mine.data;
        setState(
          app && app.status !== 'withdrawn'
            ? { kind: 'applied', application: app }
            : { kind: 'form', profile: profile.data, previous: app },
        );
      },
      (e: unknown) => {
        if (e instanceof ApiError && e.status === 401) setState({ kind: 'anon' });
        else setError(e instanceof ApiError ? e.message : 'Could not load.');
      },
    );
  }, [jobId]);

  const apply = async () => {
    setError(null);
    setSending(true);
    try {
      const res = await api<{ data: MyApplication }>(`/jobs/${jobId}/applications`, {
        body: { coverNote: note },
      });
      setState({ kind: 'applied', application: res.data });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send. Please try again.');
    } finally {
      setSending(false);
    }
  };

  return (
    <Card title="Apply">
      {error ? (
        <Alert tone="danger" className="mb-3">
          {error}
        </Alert>
      ) : null}
      {state.kind === 'loading' && !error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {state.kind === 'anon' ? (
        <Link href={`/login?next=/jobs/${jobId}`} className={`${buttonVariants()} w-full`}>
          Log in to apply
        </Link>
      ) : null}
      {state.kind === 'applied' ? (
        <div className="space-y-3 text-sm">
          <p className="flex items-center gap-2">
            <ApplicationStatusBadge status={state.application.status} />
            <span>You applied on {day(state.application.submittedAt)}.</span>
          </p>
          <Link href="/applications" className={`${buttonVariants({ variant: 'outline' })} w-full`}>
            View my applications
          </Link>
        </div>
      ) : null}
      {state.kind === 'form' && !state.profile.headline ? (
        <p className="text-sm">
          <Link href="/profile" className="font-medium underline">
            Add a headline to your profile
          </Link>{' '}
          first. Employers see your profile when you apply.
        </p>
      ) : null}
      {state.kind === 'form' && state.profile.headline ? (
        <div className="space-y-3">
          {state.previous ? (
            <p className="text-sm text-muted-foreground">
              You withdrew an application on {day(state.previous.withdrawnAt!)}. You can apply
              again.
            </p>
          ) : null}
          <Field id="apply-note" label="Note to the employer (optional)">
            <Textarea
              id="apply-note"
              rows={4}
              maxLength={COVER_NOTE_MAX}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="For example: I live nearby and can start next week."
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            {organizationName} will receive your profile as it is now
            {state.profile.resume ? `, your resume (${state.profile.resume.fileName})` : ''} and
            your email and phone number.{' '}
            {state.profile.resume ? null : (
              <Link href="/profile" className="underline">
                Add a resume
              </Link>
            )}
          </p>
          <Button className="w-full" onClick={apply} disabled={sending}>
            {sending ? 'Sending...' : 'Apply now'}
          </Button>
        </div>
      ) : null}
    </Card>
  );
}
