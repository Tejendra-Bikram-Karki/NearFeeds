import type { Metadata } from 'next';
import { EarnModeration } from './earn-moderation';

export const metadata: Metadata = { title: 'Earn ads and reports' };

export default function Page() {
  return <EarnModeration />;
}
