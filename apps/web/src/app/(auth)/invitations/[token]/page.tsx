import type { Metadata } from 'next';
import { InvitationView } from './invitation-view';

export const metadata: Metadata = { title: 'Invitation', robots: { index: false } };

export default async function InvitationPage({ params }: { params: Promise<{ token: string }> }) {
  return <InvitationView token={(await params).token} />;
}
