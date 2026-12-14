import type { Metadata } from 'next';
import { OrgOverview } from './org-overview';

export const metadata: Metadata = { title: 'Organization' };

export default function OrganizationPage() {
  return <OrgOverview />;
}
