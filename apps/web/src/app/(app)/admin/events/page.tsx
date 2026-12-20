import { Suspense } from 'react';
import { EventsAdmin } from './events-admin';

export default function AdminEventsPage() {
  return (
    <Suspense>
      <EventsAdmin />
    </Suspense>
  );
}
