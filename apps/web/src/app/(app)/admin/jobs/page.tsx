import { Suspense } from 'react';
import { JobReviews } from '../job-reviews';

export default function AdminJobsPage() {
  return (
    <Suspense>
      <JobReviews />
    </Suspense>
  );
}
