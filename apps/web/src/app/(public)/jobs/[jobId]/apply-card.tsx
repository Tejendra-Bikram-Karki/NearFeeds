'use client';

import { COVER_NOTE_MAX, SCREENING_TEXT_ANSWER_MAX } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Textarea, buttonVariants } from '@nearfeeds/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApplicationStatusBadge } from '../../../../components/application-status';
import { ApiError, api } from '../../../../lib/api-client';
import type { CandidateProfile, MyApplication, ScreeningQuestion } from '../../../../lib/types';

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
  questions = [],
}: {
  jobId: string;
  organizationName: string;
  questions?: ScreeningQuestion[];
}) {
  const [state, setState] = useState<State>({ kind: 'loading' });
  const [note, setNote] = useState('');
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const unanswered = questions.filter((q) => !(answers[q.id] ?? '').trim());
  const answerBody = () =>
    questions.map((q) => {
      const raw = (answers[q.id] ?? '').trim();
      return {
        questionId: q.id,
        answer: q.kind === 'yes_no' ? raw === 'yes' : q.kind === 'number' ? Number(raw) : raw,
      };
    });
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
        body: { coverNote: note, answers: answerBody() },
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
          {questions.length ? (
            <fieldset className="space-y-3">
              <legend className="mb-1 text-sm font-semibold">
                {organizationName} asks ({questions.length})
              </legend>
              {questions.map((q, i) =>
                q.kind === 'yes_no' ? (
                  <div key={q.id} role="radiogroup" aria-labelledby={`sq-${q.id}`}>
                    <p id={`sq-${q.id}`} className="text-sm font-medium">
                      {q.prompt}
                    </p>
                    <div className="mt-1.5 flex gap-2">
                      {(['yes', 'no'] as const).map((v) => (
                        <button
                          key={v}
                          type="button"
                          role="radio"
                          aria-checked={answers[q.id] === v}
                          onClick={() => setAnswers((a) => ({ ...a, [q.id]: v }))}
                          className={`h-9 flex-1 rounded-md border text-sm font-medium ${
                            answers[q.id] === v
                              ? 'border-primary bg-primary text-primary-foreground'
                              : 'border-border hover:bg-muted'
                          }`}
                        >
                          {v === 'yes' ? 'Yes' : 'No'}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <Field key={q.id} id={`sq-${q.id}`} label={q.prompt}>
                    <Input
                      id={`sq-${q.id}`}
                      inputMode={q.kind === 'number' ? 'numeric' : undefined}
                      maxLength={q.kind === 'number' ? 6 : SCREENING_TEXT_ANSWER_MAX}
                      placeholder={q.kind === 'number' ? 'Number' : `Answer ${i + 1}`}
                      value={answers[q.id] ?? ''}
                      onChange={(e) =>
                        setAnswers((a) => ({
                          ...a,
                          [q.id]:
                            q.kind === 'number'
                              ? e.target.value.replace(/\D/g, '')
                              : e.target.value,
                        }))
                      }
                    />
                  </Field>
                ),
              )}
            </fieldset>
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
          <Button className="w-full" onClick={apply} disabled={sending || unanswered.length > 0}>
            {sending ? 'Sending...' : 'Apply now'}
          </Button>
          {unanswered.length > 0 ? (
            <p className="text-center text-xs text-muted-foreground">
              Answer {unanswered.length === 1 ? 'the question' : 'every question'} above to apply.
            </p>
          ) : null}
        </div>
      ) : null}
    </Card>
  );
}
