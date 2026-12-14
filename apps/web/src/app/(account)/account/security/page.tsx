import type { Metadata } from 'next';
import { SecurityPanel } from './security-panel';

export const metadata: Metadata = { title: 'Account security' };

export default function SecurityPage() {
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Account security</h1>
      <SecurityPanel />
    </>
  );
}
