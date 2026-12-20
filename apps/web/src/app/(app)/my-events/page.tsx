import type { Metadata } from 'next';
import { MyEvents } from './my-events';

export const metadata: Metadata = { title: 'My events' };

export default function MyEventsPage() {
  return <MyEvents />;
}
