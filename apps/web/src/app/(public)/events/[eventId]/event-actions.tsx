'use client';

import { Icon, type IconName } from '@/components/icon';
import { type FieldDraft, SectorFieldInputs, fieldDraft } from '@/components/sector-fields';
import { Sheet } from '@/components/sheet';
import { ApiError, type CurrentUser, api } from '@/lib/api-client';
import type { EventDetail } from '@/lib/events';
import { useApi } from '@/lib/use-api';
import {
  EVENT_RESPONSE_LABELS,
  type EventResponse,
  type SectorFieldValue,
} from '@nearfeeds/constants';
import { Alert, Button, Field, Input, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type FormEvent, useCallback, useEffect, useState } from 'react';

const CHOICES: { value: EventResponse; icon: IconName }[] = [
  { value: 'going', icon: 'circle-check' },
  { value: 'interested', icon: 'star' },
  { value: 'not_interested', icon: 'x' },
];

/**
 * Joining, Interested and Not interested. Joining or Interested opens a
 * short form with the details the organizer needs; Not interested asks for
 * nothing and keeps nothing.
 */
export function EventActions({ initial }: { initial: EventDetail }) {
  const pathname = usePathname();
  const [event, setEvent] = useState(initial);
  const me = useApi<CurrentUser>('/me');
  const signedIn = me.data ? true : me.error ? false : null;
  const [form, setForm] = useState<EventResponse | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  // The server page is the same for everyone; load the visitor's own answer.
  const refresh = useCallback(() => {
    api<{ data: EventDetail }>(`/events/${initial.id}`).then(
      (res) => setEvent(res.data),
      () => undefined,
    );
  }, [initial.id]);
  const userId = me.data?.id;
  useEffect(() => {
    if (userId) refresh();
  }, [userId, refresh]);

  const closed = event.status !== 'published' || event.ended;
  const mine = event.me?.response ?? null;

  const answer = async (body: Record<string, unknown>) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: EventDetail }>(`/events/${event.id}/response`, {
        method: 'PUT',
        body,
      });
      setEvent(res.data);
      setDone(
        body['response'] === 'going'
          ? "You're in! The organizer has your details."
          : body['response'] === 'interested'
            ? 'Marked as interested. The organizer can reach you.'
            : 'Got it. We will not show your details to the organizer.',
      );
      setForm(null);
      return null;
    } catch (e) {
      const message = e instanceof ApiError ? e.message : 'Could not save. Try again.';
      setError(message);
      return e instanceof ApiError ? e : null;
    } finally {
      setBusy(false);
    }
  };

  const withdraw = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/events/${event.id}/response`, { method: 'DELETE' });
      setDone('Removed your answer.');
      refresh();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not remove. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-label="Join this event" className="nf-card space-y-4 p-5">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div>
          <p className="text-2xl font-bold">{event.goingCount}</p>
          <p className="text-xs text-muted-foreground">Joining</p>
        </div>
        <div>
          <p className="text-2xl font-bold">{event.interestedCount}</p>
          <p className="text-xs text-muted-foreground">Interested</p>
        </div>
        <div>
          <p className="text-2xl font-bold">
            {event.capacity ? Math.max(0, event.capacity - event.goingCount) : '∞'}
          </p>
          <p className="text-xs text-muted-foreground">Places left</p>
        </div>
      </div>

      {event.canManage ? (
        <Link
          href={`/my-events/${event.id}` as Route}
          className={cn(buttonVariants({ size: 'lg' }), 'w-full')}
        >
          Manage event and participants
        </Link>
      ) : closed ? (
        <p className="rounded-xl bg-muted p-3 text-center text-sm text-muted-foreground">
          {event.status === 'cancelled' ? 'This event is cancelled.' : 'This event has ended.'}
        </p>
      ) : signedIn === false ? (
        <Link
          href={`/login?next=${encodeURIComponent(pathname)}` as Route}
          className={cn(buttonVariants({ size: 'lg' }), 'w-full')}
        >
          Sign in to join
        </Link>
      ) : (
        <div className="space-y-2">
          <div role="group" aria-label="Your answer" className="grid grid-cols-3 gap-2">
            {CHOICES.map((c) => {
              const on = mine === c.value;
              const blocked =
                c.value !== 'not_interested' &&
                !on &&
                ((c.value === 'going' && event.full) ||
                  (!event.registrationOpen && (mine === null || mine === 'not_interested')));
              return (
                <button
                  key={c.value}
                  type="button"
                  aria-pressed={on}
                  disabled={busy || blocked || signedIn === null}
                  onClick={() =>
                    c.value === 'not_interested'
                      ? void answer({ response: 'not_interested' })
                      : setForm(c.value)
                  }
                  className={cn(
                    'flex flex-col items-center gap-1 rounded-xl border px-2 py-3 text-xs font-semibold transition disabled:opacity-50',
                    on
                      ? 'border-transparent bg-primary text-white shadow-sm'
                      : 'border-border hover:border-primary/40 hover:bg-primary/5',
                  )}
                >
                  <span aria-hidden className="text-xl">
                    <Icon name={c.icon} />
                  </span>
                  {EVENT_RESPONSE_LABELS[c.value]}
                </button>
              );
            })}
          </div>
          {event.full && mine !== 'going' ? (
            <p className="text-xs text-muted-foreground">
              It is full. Mark Interested and the organizer can still reach you.
            </p>
          ) : null}
          {!event.registrationOpen ? (
            <p className="text-xs text-muted-foreground">The organizer closed sign-ups.</p>
          ) : null}
          {mine && mine !== 'not_interested' ? (
            <div className="flex flex-wrap gap-3 text-xs">
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => setForm(mine)}
              >
                Edit my details
              </button>
              <button
                type="button"
                className="text-muted-foreground hover:underline"
                onClick={() => void withdraw()}
              >
                Remove my answer
              </button>
            </div>
          ) : null}
        </div>
      )}
      {done ? <Alert tone="success">{done}</Alert> : null}
      {error && !form ? <Alert tone="danger">{error}</Alert> : null}

      {form && me.data ? (
        <SignUpForm
          event={event}
          response={form}
          user={me.data}
          busy={busy}
          error={error}
          onClose={() => {
            setForm(null);
            setError(null);
          }}
          onSubmit={answer}
        />
      ) : null}
    </section>
  );
}

function SignUpForm({
  event,
  response,
  user,
  busy,
  error,
  onClose,
  onSubmit,
}: {
  event: EventDetail;
  response: EventResponse;
  user: CurrentUser;
  busy: boolean;
  error: string | null;
  onClose: () => void;
  onSubmit: (body: Record<string, unknown>) => Promise<ApiError | null>;
}) {
  const saved = event.me && event.me.response !== 'not_interested' ? event.me : null;
  const [fullName, setFullName] = useState(saved?.fullName ?? user.fullName);
  const [phone, setPhone] = useState(saved?.phone ?? user.phone ?? '');
  const [email, setEmail] = useState(saved?.email ?? user.email ?? '');
  const [answers, setAnswers] = useState<FieldDraft>(
    fieldDraft(event.formFields, saved?.answers as Record<string, SectorFieldValue> | undefined),
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setErrors({});
    const problem = await onSubmit({ response, fullName, phone, email, answers });
    if (problem?.fieldErrors.length) {
      setErrors(
        Object.fromEntries(
          problem.fieldErrors.map((f) => [f.path.replace(/^answers\./, ''), f.message]),
        ),
      );
    }
  };

  return (
    <Sheet
      title={response === 'going' ? `Join ${event.title}` : `Interested in ${event.title}`}
      onClose={onClose}
      className="sm:max-w-lg"
    >
      <form onSubmit={(e) => void submit(e)} className="space-y-4 overflow-y-auto p-5">
        <p className="text-sm text-muted-foreground">
          {event.host.name} will see these details to keep in touch about the event. Only the
          organizer and NearFeeds can see them.
        </p>
        <Field id="su-name" label="Full name" error={errors['fullName']}>
          <Input
            id="su-name"
            required
            autoComplete="name"
            value={fullName}
            onChange={(e) => setFullName(e.target.value)}
          />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="su-phone" label="Phone" error={errors['phone']}>
            <Input
              id="su-phone"
              type="tel"
              autoComplete="tel"
              placeholder="98XXXXXXXX"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Field id="su-email" label="Email" error={errors['email']}>
            <Input
              id="su-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
        </div>
        <SectorFieldInputs
          fields={event.formFields}
          values={answers}
          errors={errors}
          onChange={(k, v) => setAnswers((cur) => ({ ...cur, [k]: v }))}
        />
        {event.rules ? (
          <details className="rounded-xl bg-muted p-3 text-sm">
            <summary className="cursor-pointer font-medium">Rules for participants</summary>
            <p className="mt-2 whitespace-pre-line text-muted-foreground">{event.rules}</p>
          </details>
        ) : null}
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose}>
            Not now
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? 'Saving...' : response === 'going' ? 'Confirm I am joining' : 'Save'}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
