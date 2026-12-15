import { Suspense } from 'react';
import { ListingReviews } from './listing-reviews';

export default function AdminListingsPage() {
  return (
    <Suspense>
      <ListingReviews />
    </Suspense>
  );
}
