import type { Metadata } from 'next';
import { BillingPanel } from './billing-panel';

export const metadata: Metadata = { title: 'Billing and wallet' };

export default function Page() {
  return <BillingPanel />;
}
