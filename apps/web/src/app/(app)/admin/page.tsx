import type { Metadata } from 'next';
import { AdminQueue } from './admin-queue';
import { JobQueue } from './job-queue';

export const metadata: Metadata = { title: 'Admin' };

export default function AdminPage() {
  return (
    <div className="space-y-12">
      <JobQueue />
      <AdminQueue />
    </div>
  );
}
