'use client';

import {
  EMPLOYER_APPLICATION_STATUS_LABELS,
  type EmployerApplicationStatus,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_RECOMMENDATION_LABELS,
  type InterviewMode,
  type InterviewRecommendation,
} from '@nearfeeds/constants';
import { Badge, Button, Card, Field, Input, Select, Textarea, cn } from '@nearfeeds/ui';
import { type FormEvent, useState } from 'react';
import type { Assignee, OrgApplicationDetail, OrgInterview } from '../../../../../../lib/types';
import { formatWhen, initials } from '../../../../../../lib/types';

/** Posts an action and resolves to an error message, or null when it worked. */
export type Act = (path: string, body: Record<string, unknown>) => Promise<string | null>;

/** The next sensible stages for each stage, most likely first. */
const NEXT: Record<string, EmployerApplicationStatus[]> = {
  submitted: ['screening', 'shortlisted', 'rejected'],
  screening: ['shortlisted', 'on_hold', 'rejected'],
  shortlisted: ['interviewed', 'on_hold', 'hired', 'rejected'],
  interview_scheduled: ['interviewed', 'on_hold', 'rejected'],
  interviewed: ['hired', 'shortlisted', 'on_hold', 'declined', 'rejected'],
  on_hold: ['screening', 'shortlisted', 'rejected'],
  hired: ['declined', 'interviewed'],
  declined: ['interviewed', 'shortlisted'],
  rejected: ['screening', 'shortlisted'],
};

const ACTION_LABEL: Partial<Record<EmployerApplicationStatus, string>> = {
  screening: 'Move to screening',
  shortlisted: 'Shortlist',
  interviewed: 'Mark as interviewed',
  on_hold: 'Put on hold',
  hired: 'Mark as hired',
  declined: 'Candidate declined',
  rejected: 'Reject',
};

/** Moving the application to another stage, with an optional note for the team. */
export function StageCard({ app, act }: { app: OrgApplicationDetail; act: Act }) {
  const [target, setTarget] = useState<EmployerApplicationStatus | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const options = NEXT[app.status] ?? [];

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!target) return;
    setBusy(true);
    const err = await act('move', { status: target, note: note || undefined });
    setBusy(false);
    setError(err);
    if (!err) {
      setTarget(null);
      setNote('');
    }
  };

  return (
    <Card
      title="Move to next stage"
      description="The candidate sees the new stage. Notes stay with your team."
    >
      <div className="flex flex-wrap gap-2">
        {options.map((s, i) => (
          <Button
            key={s}
            size="sm"
            variant={
              target === s
                ? 'primary'
                : i === 0 && !target
                  ? 'primary'
                  : s === 'rejected'
                    ? 'ghost'
                    : 'outline'
            }
            className={cn(s === 'rejected' && target !== s ? 'text-danger' : '')}
            aria-pressed={target === s}
            onClick={() => setTarget(target === s ? null : s)}
          >
            {ACTION_LABEL[s] ?? EMPLOYER_APPLICATION_STATUS_LABELS[s]}
          </Button>
        ))}
      </div>
      {target ? (
        <form onSubmit={(e) => void submit(e)} className="mt-4 space-y-3">
          <Field id="move-note" label="Note for your team (optional)" error={error ?? undefined}>
            <Textarea
              id="move-note"
              value={note}
              maxLength={2000}
              placeholder={
                target === 'rejected'
                  ? 'Why this candidate is not a fit'
                  : 'Anything the team should know'
              }
              onChange={(e) => setNote(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? 'Saving...' : `Confirm: ${EMPLOYER_APPLICATION_STATUS_LABELS[target]}`}
            </Button>
            <Button variant="ghost" onClick={() => setTarget(null)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
    </Card>
  );
}

function Person({ name, sub }: { name: string; sub?: string | undefined }) {
  return (
    <span className="flex items-center gap-2">
      <span
        aria-hidden
        className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-xs font-semibold text-primary"
      >
        {initials(name)}
      </span>
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium">{name}</span>
        {sub ? <span className="block truncate text-xs text-muted-foreground">{sub}</span> : null}
      </span>
    </span>
  );
}

/** Who has the next step, and handing it to someone else. */
export function OwnerCard({
  app,
  people,
  act,
}: {
  app: OrgApplicationDetail;
  people: Assignee[] | null;
  act: Act;
}) {
  const [open, setOpen] = useState(false);
  const [memberId, setMemberId] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const me = people?.find((p) => p.isMe);
  const owner = people?.find((p) => p.memberId === app.assignee?.memberId);

  const save = async (id: string | null, withNote: string) => {
    setBusy(true);
    const err = await act('assign', { memberId: id, note: withNote || undefined });
    setBusy(false);
    setError(err);
    if (!err) {
      setOpen(false);
      setNote('');
    }
  };

  return (
    <Card title="Assigned to">
      {app.assignee ? (
        <Person name={app.assignee.name} sub={owner?.roles.join(', ')} />
      ) : (
        <p className="text-sm text-muted-foreground">
          Nobody yet. Assign a teammate to own the next step.
        </p>
      )}
      {app.can.assign ? (
        <div className="mt-3 space-y-3">
          {!open ? (
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="outline" onClick={() => setOpen(true)}>
                {app.assignee ? 'Hand off' : 'Assign'}
              </Button>
              {me && app.assignee?.memberId !== me.memberId ? (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => void save(me.memberId, '')}
                >
                  Assign to me
                </Button>
              ) : null}
            </div>
          ) : (
            <form
              className="space-y-3"
              onSubmit={(e) => {
                e.preventDefault();
                void save(memberId || null, note);
              }}
            >
              <Field id="assign-member" label="Teammate" error={error ?? undefined}>
                <Select
                  id="assign-member"
                  value={memberId}
                  onChange={(e) => setMemberId(e.target.value)}
                >
                  <option value="">Nobody</option>
                  {people?.map((p) => (
                    <option key={p.memberId} value={p.memberId}>
                      {p.name}
                      {p.isMe ? ' (you)' : ''} · {p.roles.join(', ')}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="assign-note" label="Hand-off note (optional)">
                <Textarea
                  id="assign-note"
                  value={note}
                  maxLength={2000}
                  placeholder="What should they do next?"
                  onChange={(e) => setNote(e.target.value)}
                />
              </Field>
              <div className="flex gap-2">
                <Button type="submit" size="sm" disabled={busy}>
                  {busy ? 'Saving...' : 'Save'}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
              </div>
            </form>
          )}
        </div>
      ) : null}
    </Card>
  );
}

/** "2026-12-20T10:30" for a datetime-local input, a few days ahead at 10:00. */
function defaultSlot(): string {
  const d = new Date(Date.now() + 2 * 86_400_000);
  d.setHours(10, 0, 0, 0);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Scheduling a new interview. */
function ScheduleForm({
  people,
  act,
  onDone,
}: {
  people: Assignee[] | null;
  act: Act;
  onDone: () => void;
}) {
  const me = people?.find((p) => p.isMe);
  const [when, setWhen] = useState(defaultSlot);
  const [duration, setDuration] = useState('30');
  const [mode, setMode] = useState<InterviewMode>('in_person');
  const [location, setLocation] = useState('');
  const [interviewer, setInterviewer] = useState(me?.memberId ?? '');
  const [message, setMessage] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    const err = await act('interviews', {
      scheduledAt: new Date(when).toISOString(),
      durationMinutes: Number(duration),
      mode,
      location: location || undefined,
      interviewerMemberId: interviewer || me?.memberId,
      messageToCandidate: message || undefined,
    });
    setBusy(false);
    setError(err);
    if (!err) onDone();
  };

  return (
    <form onSubmit={(e) => void submit(e)} className="space-y-3">
      <div className="grid grid-cols-[1fr_6rem] gap-2">
        <Field id="iv-when" label="Date and time">
          <Input
            id="iv-when"
            type="datetime-local"
            required
            value={when}
            onChange={(e) => setWhen(e.target.value)}
          />
        </Field>
        <Field id="iv-duration" label="Length">
          <Select id="iv-duration" value={duration} onChange={(e) => setDuration(e.target.value)}>
            {['15', '30', '45', '60', '90'].map((m) => (
              <option key={m} value={m}>
                {m} min
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div
        role="radiogroup"
        aria-label="How"
        className="grid grid-cols-3 gap-1 rounded-lg bg-muted p-1"
      >
        {(Object.keys(INTERVIEW_MODE_LABELS) as InterviewMode[]).map((m) => (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={mode === m}
            onClick={() => setMode(m)}
            className={cn(
              'rounded-md px-2 py-1.5 text-xs font-medium transition-colors',
              mode === m ? 'bg-surface text-foreground shadow-sm' : 'text-muted-foreground',
            )}
          >
            {INTERVIEW_MODE_LABELS[m]}
          </button>
        ))}
      </div>
      {mode !== 'phone' ? (
        <Field id="iv-location" label={mode === 'video' ? 'Meeting link' : 'Address'}>
          <Input
            id="iv-location"
            value={location}
            maxLength={300}
            placeholder={
              mode === 'video' ? 'https://meet...' : 'Head office, 2nd floor, Main Street'
            }
            onChange={(e) => setLocation(e.target.value)}
          />
        </Field>
      ) : null}
      <Field
        id="iv-interviewer"
        label="Interviewer"
        hint="It is handed to them until they record feedback."
      >
        <Select
          id="iv-interviewer"
          value={interviewer}
          onChange={(e) => setInterviewer(e.target.value)}
        >
          {people?.map((p) => (
            <option key={p.memberId} value={p.memberId}>
              {p.name}
              {p.isMe ? ' (you)' : ''} · {p.roles.join(', ')}
            </option>
          ))}
        </Select>
      </Field>
      <Field id="iv-message" label="Message to the candidate (optional)">
        <Textarea
          id="iv-message"
          value={message}
          maxLength={2000}
          placeholder="Bring your citizenship card and a copy of your CV."
          onChange={(e) => setMessage(e.target.value)}
        />
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? 'Scheduling...' : 'Schedule interview'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Recording how an interview went. */
function FeedbackForm({
  interview,
  act,
  onDone,
}: {
  interview: OrgInterview;
  act: Act;
  onDone: () => void;
}) {
  const [rec, setRec] = useState<InterviewRecommendation | ''>('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (!rec) return setError('Pick a recommendation.');
        setBusy(true);
        void act(`interviews/${interview.id}`, {
          action: 'complete',
          recommendation: rec,
          feedback,
        }).then((err) => {
          setBusy(false);
          setError(err);
          if (!err) onDone();
        });
      }}
    >
      <div role="radiogroup" aria-label="Recommendation" className="grid grid-cols-2 gap-2">
        {(Object.keys(INTERVIEW_RECOMMENDATION_LABELS) as InterviewRecommendation[]).map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={rec === r}
            onClick={() => setRec(r)}
            className={cn(
              'rounded-lg border px-2 py-2 text-sm font-medium transition-colors',
              rec === r
                ? r.endsWith('yes')
                  ? 'border-success bg-success-soft text-success'
                  : 'border-danger bg-danger-soft text-danger'
                : 'border-border hover:bg-muted',
            )}
          >
            {INTERVIEW_RECOMMENDATION_LABELS[r]}
          </button>
        ))}
      </div>
      <Field id="iv-feedback" label="Feedback">
        <Textarea
          id="iv-feedback"
          required
          value={feedback}
          maxLength={2000}
          placeholder="Strengths, concerns and anything to follow up on"
          onChange={(e) => setFeedback(e.target.value)}
        />
      </Field>
      {error ? <p className="text-sm text-danger">{error}</p> : null}
      <div className="flex gap-2">
        <Button type="submit" disabled={busy}>
          {busy ? 'Saving...' : 'Save feedback'}
        </Button>
        <Button variant="ghost" onClick={onDone}>
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** Interviews: the upcoming one with actions, past ones with feedback, and scheduling. */
export function InterviewCard({
  app,
  people,
  act,
}: {
  app: OrgApplicationDetail;
  people: Assignee[] | null;
  act: Act;
}) {
  const [scheduling, setScheduling] = useState(false);
  const [completing, setCompleting] = useState<string | null>(null);
  const shown = app.interviews.filter((i) => i.status !== 'cancelled');
  if (!shown.length && !app.can.schedule) return null;

  return (
    <Card title="Interviews">
      <ul className="space-y-3">
        {shown.map((i) => (
          <li
            key={i.id}
            className={cn(
              'rounded-lg border p-3',
              i.status === 'scheduled' ? 'border-primary/30 bg-primary-soft/50' : 'border-border',
            )}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-sm font-semibold">{formatWhen(i.scheduledAt)}</p>
                <p className="text-xs text-muted-foreground">
                  {INTERVIEW_MODE_LABELS[i.mode as InterviewMode]} · {i.durationMinutes} min
                  {i.interviewer ? ` · with ${i.interviewer.name}` : ''}
                </p>
                {i.location ? <p className="mt-1 text-xs break-words">{i.location}</p> : null}
              </div>
              <Badge tone={i.status === 'scheduled' ? 'info' : 'success'}>
                {i.status === 'scheduled' ? 'Upcoming' : 'Done'}
              </Badge>
            </div>
            {i.recommendation ? (
              <div className="mt-2 rounded-md bg-surface p-2 text-sm">
                <p className="font-medium">
                  {INTERVIEW_RECOMMENDATION_LABELS[i.recommendation as InterviewRecommendation]}
                </p>
                {i.feedback ? (
                  <p className="mt-1 whitespace-pre-line text-muted-foreground">{i.feedback}</p>
                ) : null}
              </div>
            ) : null}
            {completing === i.id ? (
              <FeedbackForm interview={i} act={act} onDone={() => setCompleting(null)} />
            ) : i.canComplete || i.canCancel ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {i.canComplete ? (
                  <Button size="sm" onClick={() => setCompleting(i.id)}>
                    Record feedback
                  </Button>
                ) : null}
                {i.canCancel ? (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => void act(`interviews/${i.id}`, { action: 'cancel' })}
                  >
                    Cancel interview
                  </Button>
                ) : null}
              </div>
            ) : null}
          </li>
        ))}
      </ul>
      {app.can.schedule ? (
        scheduling ? (
          <div className={shown.length ? 'mt-4' : ''}>
            <ScheduleForm people={people} act={act} onDone={() => setScheduling(false)} />
          </div>
        ) : (
          <Button
            variant={shown.length ? 'outline' : 'primary'}
            className={cn('w-full', shown.length ? 'mt-3' : '')}
            onClick={() => setScheduling(true)}
          >
            Schedule an interview
          </Button>
        )
      ) : null}
    </Card>
  );
}
