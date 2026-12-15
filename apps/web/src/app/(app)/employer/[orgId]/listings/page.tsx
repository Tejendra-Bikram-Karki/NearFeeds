import type { Metadata } from 'next';
import { ListingsPanel } from './listings-panel';

export const metadata: Metadata = { title: 'Listings' };

export default function Page() {
  return <ListingsPanel />;
}
