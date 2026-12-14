import type { Metadata } from 'next';
import { VerificationPanel } from './verification-panel';

export const metadata: Metadata = { title: 'Verification' };

export default function VerificationPage() {
  return <VerificationPanel />;
}
