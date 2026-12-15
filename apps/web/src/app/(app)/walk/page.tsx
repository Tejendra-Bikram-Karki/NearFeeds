import type { Metadata } from 'next';
import { Suspense } from 'react';
import { WalkView } from './walk-view';

export const metadata: Metadata = { title: 'Walk Together' };

export default function WalkPage() {
  return (
    <Suspense>
      <WalkView />
    </Suspense>
  );
}
