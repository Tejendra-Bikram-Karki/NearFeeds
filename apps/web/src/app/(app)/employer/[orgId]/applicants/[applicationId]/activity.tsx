'use client';

import { Icon, type IconName } from '@/components/icon';
import {
  EMPLOYER_APPLICATION_STATUS_LABELS,
  INTERVIEW_MODE_LABELS,
  INTERVIEW_RECOMMENDATION_LABELS,
  type ApplicationStatus,
  type InterviewMode,
  type InterviewRecommendation,
} from '@nearfeeds/constants';
import { Button, Card, Textarea, cn } from '@nearfeeds/ui';
import { useState } from 'react';
import type { OrgApplicationDetail } from '../../../../../../lib/types';
import { formatWhen } from '../../../../../../lib/types';
import type { Act } from './pipeline-cards';

type Event = OrgApplicationDetail['events'][number];

const label = (s: string | null) =>
  s ? (EMPLOYER_APPLICATION_STATUS_LABELS[s as ApplicationStatus] ?? s) : '';

function describe(e: Event): { icon: IconName; text: string; tone: string } {
  const who = e.actorName ?? 'Your team';
  const m = (e.metadata ?? {}) as Record<string, string>;
  switch (e.type) {
    case 'submitted':
      return { icon: 'inbox', text: 'Applied', tone: 'bg-primary-soft' };
    case 'resubmitted':
      return { icon: 'inbox', text: 'Applied again', tone: 'bg-primary-soft' };
    case 'withdrawn':
      return { icon: 'undo', text: 'The candidate withdrew', tone: 'bg-muted' };
    case 'viewed':
      return {
        icon: 'eye',
        text: `${who} opened it and started screening`,
        tone: 'bg-warning-soft',
      };
    case 'assigned':
      return {
        icon: 'handshake',
        text: `${who} assigned it to ${m['name'] ?? 'a teammate'}`,
        tone: 'bg-muted',
      };
    case 'unassigned':
      return { icon: 'handshake', text: `${who} took it off everyone's list`, tone: 'bg-muted' };
    case 'note':
      return { icon: 'notebook-pen', text: `${who} added a note`, tone: 'bg-muted' };
    case 'interview_scheduled':
      return {
        icon: 'calendar',
        text: `${who} scheduled ${INTERVIEW_MODE_LABELS[m['mode'] as InterviewMode]?.toLowerCase() ?? 'an interview'} for ${m['scheduledAt'] ? formatWhen(m['scheduledAt']) : 'later'}${m['interviewer'] ? ` with ${m['interviewer']}` : ''}`,
        tone: 'bg-primary-soft',
      };
    case 'interview_completed':
      return {
        icon: 'circle-check',
        text: `${who} recorded interview feedback${m['recommendation'] ? `: ${INTERVIEW_RECOMMENDATION_LABELS[m['recommendation'] as InterviewRecommendation]}` : ''}`,
        tone: 'bg-success-soft',
      };
    case 'interview_cancelled':
      return { icon: 'x', text: `${who} cancelled the interview`, tone: 'bg-muted' };
    default:
      return {
        icon:
          e.toStatus === 'hired'
            ? 'circle-check'
            : e.toStatus === 'rejected'
              ? 'ban'
              : 'arrow-right',
        text: `${who} moved it from ${label(e.fromStatus)} to ${label(e.toStatus)}`,
        tone:
          e.toStatus === 'hired'
            ? 'bg-success-soft'
            : e.toStatus === 'rejected'
              ? 'bg-danger-soft'
              : 'bg-muted',
      };
  }
}

/** Everything that happened, newest first, with private team notes. */
export function Activity({ app, act }: { app: OrgApplicationDetail; act: Act }) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const events = [...app.events].reverse();

  return (
    <Card title="Activity" description="Notes are private to your team.">
      {app.can.note ? (
        <form
          className="mb-5 space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            setBusy(true);
            void act('notes', { note }).then((err) => {
              setBusy(false);
              setError(err);
              if (!err) setNote('');
            });
          }}
        >
          <Textarea
            aria-label="Add a note"
            className="min-h-16"
            value={note}
            maxLength={2000}
            placeholder="Add a note for your team..."
            onChange={(e) => setNote(e.target.value)}
          />
          {error ? <p className="text-sm text-danger">{error}</p> : null}
          <div className="flex justify-end">
            <Button type="submit" size="sm" disabled={busy || !note.trim()}>
              {busy ? 'Saving...' : 'Add note'}
            </Button>
          </div>
        </form>
      ) : null}
      <ol className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-4 before:w-px before:bg-border">
        {events.map((e) => {
          const d = describe(e);
          return (
            <li key={e.id} className="relative flex gap-3">
              <span
                aria-hidden
                className={cn(
                  'relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full text-sm ring-4 ring-surface',
                  d.tone,
                )}
              >
                <Icon name={d.icon} />
              </span>
              <div className="min-w-0 flex-1 pt-1">
                <p className="text-sm">{d.text}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(e.createdAt).toLocaleString('en-GB', {
                    day: 'numeric',
                    month: 'short',
                    hour: '2-digit',
                    minute: '2-digit',
                  })}
                </p>
                {e.note ? (
                  <p className="mt-2 rounded-lg bg-muted p-3 text-sm whitespace-pre-line">
                    {e.note}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ol>
    </Card>
  );
}
