import { Suspense } from 'react';
import { BillingAdmin } from './billing-admin';

export default function AdminBillingPage() {
  return (
    <Suspense>
      <BillingAdmin />
    </Suspense>
  );
}
