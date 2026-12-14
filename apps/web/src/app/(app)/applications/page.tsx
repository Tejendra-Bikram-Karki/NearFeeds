import type { Metadata } from 'next';
import { ApplicationsList } from './applications-list';

export const metadata: Metadata = { title: 'My applications' };

export default function ApplicationsPage() {
  return <ApplicationsList />;
}
