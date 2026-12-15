'use client';

import { useEffect, useState } from 'react';
import { API_UNREACHABLE_EVENT } from '../lib/api-client';

const RETRY_MS = 5_000;

/**
 * Shows a slim banner while NearFeeds cannot be reached, checks again every few
 * seconds, and hides itself as soon as the API answers.
 */
export function ConnectionBanner() {
  const [down, setDown] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const markDown = () => setDown(true);
    window.addEventListener(API_UNREACHABLE_EVENT, markDown);
    window.addEventListener('offline', markDown);
    return () => {
      window.removeEventListener(API_UNREACHABLE_EVENT, markDown);
      window.removeEventListener('offline', markDown);
    };
  }, []);

  useEffect(() => {
    if (!down) return;
    let stopped = false;
    const check = async () => {
      setChecking(true);
      const ok = await fetch('/api/v1/health/live', { cache: 'no-store' })
        .then((r) => r.ok)
        .catch(() => false);
      if (stopped) return;
      setChecking(false);
      if (ok) setDown(false);
    };
    const timer = window.setInterval(() => void check(), RETRY_MS);
    window.addEventListener('online', check);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      window.removeEventListener('online', check);
    };
  }, [down]);

  if (!down) return null;
  return (
    <div
      role="status"
      aria-live="polite"
      className="sticky top-0 z-50 flex items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-950 dark:bg-amber-900 dark:text-amber-50"
    >
      <span aria-hidden className="size-2 animate-pulse rounded-full bg-current" />
      <span>
        Can&apos;t reach NearFeeds right now. {checking ? 'Checking…' : 'Retrying automatically.'}
      </span>
      <button
        type="button"
        className="font-medium underline underline-offset-4"
        onClick={() => window.location.reload()}
      >
        Reload
      </button>
    </div>
  );
}
