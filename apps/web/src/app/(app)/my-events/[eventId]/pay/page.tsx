import type { Metadata } from 'next';
import { PayHostingFee } from './pay-hosting-fee';

export const metadata: Metadata = { title: 'Pay the hosting fee', robots: { index: false } };

export default async function PayPage({ params }: { params: Promise<{ eventId: string }> }) {
  return <PayHostingFee id={(await params).eventId} />;
}
