import { Suspense } from 'react';
import { ContentManager } from '../content/content-manager';

export default function AdminListingsPage() {
  return (
    <Suspense>
      <ContentManager type="listing" />
    </Suspense>
  );
}
