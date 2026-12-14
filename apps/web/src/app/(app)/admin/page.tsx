import type { Metadata } from 'next';
import { AdminQueue } from './admin-queue';

export const metadata: Metadata = { title: 'Admin' };

export default function AdminPage() {
  return <AdminQueue />;
}
