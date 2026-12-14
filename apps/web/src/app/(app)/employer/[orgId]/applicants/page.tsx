import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ApplicantsPanel } from './applicants-panel';

export const metadata: Metadata = { title: 'Applicants' };

export default function Page() {
  return (
    <Suspense>
      <ApplicantsPanel />
    </Suspense>
  );
}
