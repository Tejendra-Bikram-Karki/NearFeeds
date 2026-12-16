'use client';

import { Button } from '@nearfeeds/ui';
import Link from 'next/link';

/** A calm, branded fallback for errors and outages, with a way to try again. */
export function ErrorState({ onRetry }: { onRetry?: () => void }) {
  return (
    <div
      role="alert"
      className="mx-auto flex max-w-xl flex-col items-start justify-center gap-4 px-6 py-20"
    >
      <p className="text-sm font-medium text-primary">Temporarily unavailable</p>
      <h1 className="text-3xl font-semibold tracking-tight">We could not load this page</h1>
      <p className="text-muted-foreground">
        NearFeeds may be restarting or your connection dropped. Your data is safe. Try again in a
        moment.
      </p>
      <div className="flex flex-wrap gap-3">
        <Button onClick={onRetry ?? (() => window.location.reload())}>Try again</Button>
        <Link
          href="/"
          className="inline-flex items-center px-2 font-medium text-primary underline-offset-4 hover:underline"
        >
          Go to the home page
        </Link>
      </div>
    </div>
  );
}
