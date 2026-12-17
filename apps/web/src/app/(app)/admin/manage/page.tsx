import type { Metadata } from 'next';
import { ManageView } from './manage-view';

export const metadata: Metadata = { title: 'Bulk manager' };

export default function AdminManagePage() {
  return <ManageView />;
}
