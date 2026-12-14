'use client';

import { Alert, Card, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { JobCardView } from '@/components/job-card';
import type { JobCard } from '@/lib/types';
import { useApi } from '@/lib/use-api';

interface SavedJob {
  savedAt: string;
  open: boolean;
  applied: boolean;
  job: JobCard;
}

/** Jobs I saved for later, newest first. Closed ones stay, greyed out. */
export function SavedJobsList() {
  const list = useApi<SavedJob[]>('/me/saved-jobs');
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const items = list.data?.filter((s) => !removed.has(s.job.id));

  if (list.error) return <Alert tone="danger">{list.error.message}</Alert>;
  if (!items) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!items.length) {
    return (
      <Card title="No saved jobs yet">
        <p className="text-sm text-muted-foreground">
          Tap the bookmark on any job to save it here and come back to it later.
        </p>
        <Link href="/jobs" className={`${buttonVariants()} mt-4`}>
          Find jobs near you
        </Link>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {items.length} saved {items.length === 1 ? 'job' : 'jobs'}. Only you can see this list.
      </p>
      <ul className="grid gap-3 sm:grid-cols-2">
        {items.map((s) => (
          <li key={s.job.id} className={cn('space-y-1.5', !s.open && 'opacity-60')}>
            <SavedCard s={s} onRemoved={() => setRemoved((r) => new Set(r).add(s.job.id))} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function SavedCard({ s, onRemoved }: { s: SavedJob; onRemoved: () => void }) {
  return (
    <>
      <JobCardView job={s.job} onSavedChange={(saved) => !saved && onRemoved()} />
      <p className="flex flex-wrap gap-x-2 px-1 text-xs text-muted-foreground">
        <span>Saved {new Date(s.savedAt).toLocaleDateString('en-GB')}</span>
        {s.applied ? <span className="font-medium text-success">· Applied</span> : null}
        {!s.open ? <span className="font-medium text-danger">· No longer accepting</span> : null}
        {s.open && !s.applied ? (
          <Link href={`/jobs/${s.job.id}#apply` as Route} className="text-primary hover:underline">
            · Apply now
          </Link>
        ) : null}
      </p>
    </>
  );
}
