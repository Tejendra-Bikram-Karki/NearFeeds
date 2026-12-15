'use client';

import { useEffect } from 'react';
import { ErrorState } from '../components/error-state';

/** Catches errors below the root layout so one failed request never shows a crash. */
export default function RouteError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  return <ErrorState onRetry={retry} />;
}
