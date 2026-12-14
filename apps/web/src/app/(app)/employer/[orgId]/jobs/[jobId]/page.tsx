import type { Metadata } from 'next';
import { EditJob } from './edit-job';

export const metadata: Metadata = { title: 'Job' };

export default function Page() {
  return <EditJob />;
}
