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
  const [offline, setOffline] = useState(false);
  const [checking, setChecking] = useState(false);

  useEffect(() => {
    const markDown = () => {
      setOffline(navigator.onLine === false);
      setDown(true);
    };
    const markOnline = () => setOffline(false);
    if (navigator.onLine === false) markDown();
    window.addEventListener(API_UNREACHABLE_EVENT, markDown);
    window.addEventListener('offline', markDown);
    window.addEventListener('online', markOnline);
    return () => {
      window.removeEventListener(API_UNREACHABLE_EVENT, markDown);
      window.removeEventListener('offline', markDown);
      window.removeEventListener('online', markOnline);
    };
  }, []);

  useEffect(() => {
    if (!down) return;
    let stopped = false;
    const check = async () => {
      if (navigator.onLine === false) {
        setOffline(true);
        return;
      }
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
      className={
        offline
          ? 'sticky top-0 z-50 flex items-center justify-center gap-3 bg-slate-800 px-4 py-2 text-sm text-white'
          : 'sticky top-0 z-50 flex items-center justify-center gap-3 bg-amber-100 px-4 py-2 text-sm text-amber-950 dark:bg-amber-900 dark:text-amber-50'
      }
    >
      <span aria-hidden className="size-2 animate-pulse rounded-full bg-current" />
      {offline ? (
        <span>
          You&apos;re offline. Check your Wi-Fi or mobile data. NearFeeds will reconnect on its own.
        </span>
      ) : (
        <span>
          Can&apos;t reach NearFeeds right now. {checking ? 'Checking…' : 'Retrying automatically.'}
        </span>
      )}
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
