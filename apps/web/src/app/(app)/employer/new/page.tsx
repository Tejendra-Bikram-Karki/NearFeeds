import type { Metadata } from 'next';
import { NewOrganization } from './new-organization';

export const metadata: Metadata = { title: 'Create an organization' };

export default function NewOrganizationPage() {
  return <NewOrganization />;
}
