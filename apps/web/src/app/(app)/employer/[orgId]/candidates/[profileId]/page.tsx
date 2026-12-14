import type { Metadata } from 'next';
import { CandidateView } from './candidate-view';

export const metadata: Metadata = { title: 'Candidate' };

export default function Page() {
  return <CandidateView />;
}
