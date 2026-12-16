import type { Metadata } from 'next';
import { Suspense } from 'react';
import { Checkout } from './checkout';

export const metadata: Metadata = { title: 'Checkout', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <Checkout />
    </Suspense>
  );
}
