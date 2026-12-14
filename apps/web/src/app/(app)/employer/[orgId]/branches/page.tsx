import type { Metadata } from 'next';
import { BranchesPanel } from './branches-panel';

export const metadata: Metadata = { title: 'Branches' };

export default function BranchesPage() {
  return <BranchesPanel />;
}
