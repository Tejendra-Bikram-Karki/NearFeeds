import { Suspense } from 'react';
import { WalkReports } from './walk-reports';

export default function AdminWalkPage() {
  return (
    <Suspense>
      <WalkReports />
    </Suspense>
  );
}
