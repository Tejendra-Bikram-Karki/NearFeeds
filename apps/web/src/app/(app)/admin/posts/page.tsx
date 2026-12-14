import { Suspense } from 'react';
import { PostReports } from './post-reports';

export default function AdminPostsPage() {
  return (
    <Suspense>
      <PostReports />
    </Suspense>
  );
}
