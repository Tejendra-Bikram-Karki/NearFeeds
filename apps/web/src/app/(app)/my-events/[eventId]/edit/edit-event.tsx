'use client';

import { EventForm } from '@/components/event-form';
import type { ManagedEvent } from '@/lib/events';
import { useApi } from '@/lib/use-api';
import { Alert } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';

export function EditEvent({ id }: { id: string }) {
  const event = useApi<ManagedEvent>(`/events/${id}/manage`);
  if (event.error) return <Alert tone="danger">{event.error.message}</Alert>;
  if (!event.data) return <p className="text-sm text-muted-foreground">Loading...</p>;
  return (
    <div className="space-y-6">
      <div>
        <Link
          href={`/my-events/${id}` as Route}
          className="text-sm text-muted-foreground hover:text-primary"
        >
          ← Back to the event
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Edit {event.data.title}</h1>
        {event.data.status === 'published' && !event.data.host.verified ? (
          <Alert tone="warning" className="mt-3">
            Changes to a live event go back to NearFeeds for a quick review. People who signed up
            stay on your list.
          </Alert>
        ) : null}
      </div>
      <EventForm initial={event.data} />
    </div>
  );
}
