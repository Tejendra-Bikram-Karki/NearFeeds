import type { Metadata } from 'next';
import { EditListing } from './edit-listing';

export const metadata: Metadata = { title: 'Listing' };

export default function Page() {
  return <EditListing />;
}
