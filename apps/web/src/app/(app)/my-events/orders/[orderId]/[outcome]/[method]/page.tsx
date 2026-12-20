import type { Metadata } from 'next';
import { Suspense } from 'react';
import { EventPaymentReturn } from './payment-return';

export const metadata: Metadata = { title: 'Payment', robots: { index: false } };

export default function Page() {
  return (
    <Suspense>
      <EventPaymentReturn />
    </Suspense>
  );
}
