import type { Metadata } from 'next';
import { PersonView } from './person-view';

export const metadata: Metadata = { title: 'Profile' };

export default async function PersonPage({ params }: { params: Promise<{ userId: string }> }) {
  return <PersonView userId={(await params).userId} />;
}
