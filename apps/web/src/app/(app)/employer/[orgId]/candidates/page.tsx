import type { Metadata } from 'next';
import { CandidateSearch } from './candidate-search';

export const metadata: Metadata = { title: 'Find candidates' };

export default function Page() {
  return <CandidateSearch />;
}
