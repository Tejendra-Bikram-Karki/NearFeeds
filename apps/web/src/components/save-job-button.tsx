'use client';

import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { ApiError, api } from '@/lib/api-client';

/**
 * Which jobs I saved, loaded once per page and shared by every save button.
 * `null` means not signed in.
 */
let saved: Set<string> | null | undefined;
let loading: Promise<void> | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load(fresh = false) {
  if (fresh) loading = null;
  loading ??= api<{ data: string[] }>('/me/saved-jobs/ids').then(
    (r) => {
      saved = new Set(r.data);
      emit();
    },
    () => {
      saved = null;
      emit();
    },
  );
  return loading;
}

function useSaved() {
  return useSyncExternalStore(
    (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    () => saved,
    () => undefined,
  );
}

/** Bookmark a job to come back to it (LinkedIn's "Save"). */
export function SaveJobButton({
  jobId,
  variant = 'icon',
  className,
  onChange,
}: {
  jobId: string;
  variant?: 'icon' | 'button';
  className?: string;
  onChange?: (saved: boolean) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const ids = useSaved();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (saved === undefined) void load();
  }, []);

  const isSaved = ids?.has(jobId) ?? false;

  const toggle = async () => {
    let current = ids;
    if (current === null) {
      // Maybe they logged in since this page first checked.
      await load(true);
      current = saved;
      if (!current) {
        router.push(`/login?next=${encodeURIComponent(pathname)}` as Route);
        return;
      }
    }
    if (!current) return;
    setBusy(true);
    setError(null);
    const next = !current.has(jobId);
    try {
      await api(`/me/saved-jobs/${jobId}`, { method: next ? 'PUT' : 'DELETE' });
      const copy = new Set(current);
      if (next) copy.add(jobId);
      else copy.delete(jobId);
      saved = copy;
      emit();
      onChange?.(next);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save this job.');
    } finally {
      setBusy(false);
    }
  };

  const label = isSaved ? 'Saved' : 'Save';
  return (
    <span className={cn('relative z-10 inline-flex flex-col items-end', className)}>
      <button
        type="button"
        aria-pressed={isSaved}
        aria-label={variant === 'icon' ? (isSaved ? 'Unsave job' : 'Save job') : undefined}
        title={isSaved ? 'Saved. Click to remove.' : 'Save this job for later'}
        disabled={busy || ids === undefined}
        onClick={(e) => {
          e.preventDefault();
          void toggle();
        }}
        className={cn(
          'inline-flex items-center justify-center gap-1.5 transition-colors disabled:opacity-60',
          variant === 'icon'
            ? 'size-9 rounded-full hover:bg-primary-soft'
            : 'h-10 rounded-lg border px-4 text-sm font-medium',
          variant === 'button' &&
            (isSaved
              ? 'border-primary bg-primary-soft text-primary'
              : 'border-border hover:border-primary hover:text-primary'),
          isSaved ? 'text-primary' : 'text-muted-foreground',
        )}
      >
        <svg
          aria-hidden
          viewBox="0 0 24 24"
          className="size-5"
          fill={isSaved ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth={1.8}
          strokeLinejoin="round"
        >
          <path d="M6 3.75h12a.75.75 0 0 1 .75.75v16.13a.37.37 0 0 1-.6.3L12 16.5l-6.15 4.43a.37.37 0 0 1-.6-.3V4.5A.75.75 0 0 1 6 3.75Z" />
        </svg>
        {variant === 'button' ? label : null}
      </button>
      {error ? (
        <span role="alert" className="mt-1 max-w-56 text-right text-xs text-danger">
          {error}
        </span>
      ) : null}
    </span>
  );
}
