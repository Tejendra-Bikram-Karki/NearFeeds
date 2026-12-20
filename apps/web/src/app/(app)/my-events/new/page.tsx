import { EventForm } from '@/components/event-form';
import type { Metadata, Route } from 'next';
import Link from 'next/link';

export const metadata: Metadata = { title: 'Host an event' };

export default function NewEventPage() {
  return (
    <div className="space-y-6">
      <div>
        <Link
          href={'/my-events' as Route}
          className="text-sm text-muted-foreground hover:text-primary"
        >
          ← My events
        </Link>
        <h1 className="mt-2 text-2xl font-bold tracking-tight">Host an event</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Hackathon, match, gig, class, meetup or anything else. NearFeeds checks events from new
          organizers before they go live, usually within a working day.
        </p>
      </div>
      <EventForm />
    </div>
  );
}
