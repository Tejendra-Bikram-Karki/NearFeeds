import type { Metadata } from 'next';
import { AdsPanel } from './ads-panel';

export const metadata: Metadata = { title: 'Sponsored reels' };

export default function Page() {
  return <AdsPanel />;
}
