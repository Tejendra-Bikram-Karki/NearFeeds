import type { Metadata } from 'next';
import { Suspense } from 'react';
import { ConnectIpsReturn } from './connectips-return';

export const metadata: Metadata = { title: 'Payment', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <ConnectIpsReturn />
    </Suspense>
  );
}
