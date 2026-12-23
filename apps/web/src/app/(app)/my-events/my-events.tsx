'use client';

import { Icon } from '@/components/icon';
import { EventCardView } from '@/components/event-card';
import {
  type EventCard,
  type MyHostedEvent,
  eventStatusLabel,
  eventStatusTone,
} from '@/lib/events';
import { useApi } from '@/lib/use-api';
import { EVENT_RESPONSE_LABELS, type EventResponse } from '@nearfeeds/constants';
import { Alert, Badge, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';

/** Events I host, and events I said I am joining or interested in. */
export function MyEvents() {
  const [tab, setTab] = useState<'hosting' | 'joining'>('hosting');
  const hosting = useApi<MyHostedEvent[]>('/events/mine');
  const joining = useApi<(EventCard & { myResponse: EventResponse })[]>('/events/responses/mine');
  const closed = hosting.error?.status === 404;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">My events</h1>
          <p className="text-sm text-muted-foreground">
            Host events, follow their review and see who is coming.
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={'/events' as Route} className={buttonVariants({ variant: 'outline' })}>
            Find events
          </Link>
          <Link href={'/my-events/new' as Route} className={buttonVariants()}>
            Host an event
          </Link>
        </div>
      </div>
      {closed ? (
        <Alert>Events are not open yet. Check back soon.</Alert>
      ) : (
        <>
          <div role="tablist" className="flex w-fit rounded-full bg-muted p-1 text-sm">
            {(
              [
                ['hosting', `Hosting${hosting.data ? ` (${hosting.data.length})` : ''}`],
                ['joining', `Joining${joining.data ? ` (${joining.data.length})` : ''}`],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                role="tab"
                aria-selected={tab === k}
                onClick={() => setTab(k)}
                className={cn(
                  'rounded-full px-4 py-1.5 font-medium',
                  tab === k ? 'bg-surface shadow-sm' : 'text-muted-foreground',
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {tab === 'hosting' ? (
            !hosting.data ? (
              <p className="text-sm text-muted-foreground">Loading...</p>
            ) : hosting.data.length === 0 ? (
              <div className="nf-card p-8 text-center">
                <p className="text-4xl" aria-hidden>
                  <Icon name="calendar" />
                </p>
                <p className="mt-2 font-semibold">You have not hosted an event yet</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Create one in a few minutes: topic, poster, place and time.
                </p>
                <Link href={'/my-events/new' as Route} className={cn(buttonVariants(), 'mt-4')}>
                  Host an event
                </Link>
              </div>
            ) : (
              <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {hosting.data.map((e) => (
                  <li key={e.id} className="relative">
                    <EventCardView event={e} href={`/my-events/${e.id}`} />
                    <Badge
                      tone={eventStatusTone(e)}
                      className="pointer-events-none absolute top-12 right-3 z-10 shadow"
                    >
                      {eventStatusLabel(e)}
                    </Badge>
                  </li>
                ))}
              </ul>
            )
          ) : !joining.data ? (
            <p className="text-sm text-muted-foreground">Loading...</p>
          ) : joining.data.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              Events you mark Joining or Interested show here.{' '}
              <Link href={'/events' as Route} className="text-primary">
                Find events near you
              </Link>
            </p>
          ) : (
            <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {joining.data.map((e) => (
                <li key={e.id} className="relative">
                  <EventCardView event={e} />
                  <Badge
                    tone={e.status === 'cancelled' ? 'danger' : 'info'}
                    className="pointer-events-none absolute top-12 right-3 z-10 shadow"
                  >
                    {e.status === 'cancelled' ? 'Cancelled' : EVENT_RESPONSE_LABELS[e.myResponse]}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  );
}
