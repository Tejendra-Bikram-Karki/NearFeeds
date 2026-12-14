import type { Metadata } from 'next';
import { FeedView } from './feed-view';

export const metadata: Metadata = { title: 'Nearby feed' };

export default function FeedPage() {
  return <FeedView />;
}
