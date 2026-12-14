'use client';

import { JobMap } from './job-map';

/** A small map with the workplace pin. */
export function JobMapStatic({
  point,
  title,
}: {
  point: { lat: number; lng: number };
  title: string;
}) {
  return (
    <div aria-label={`Where ${title} is`}>
      <JobMap pins={[]} origin={point} className="h-64" />
    </div>
  );
}
