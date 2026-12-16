import { Suspense } from 'react';
import { ContentManager } from '../content/content-manager';

export default function AdminJobsPage() {
  return (
    <Suspense>
      <ContentManager type="job" />
    </Suspense>
  );
}
