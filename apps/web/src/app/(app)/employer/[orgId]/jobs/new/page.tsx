import type { Metadata } from 'next';
import { NewJob } from './new-job';

export const metadata: Metadata = { title: 'Post a job' };

export default function Page() {
  return <NewJob />;
}
