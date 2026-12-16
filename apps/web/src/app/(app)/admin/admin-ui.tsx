'use client';

import { cn } from '@nearfeeds/ui';

/** A row of tabs as buttons, with optional counts. */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
}: {
  label: string;
  tabs: { value: T; label: string; count?: number | undefined }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label={label}
      className="flex max-w-full flex-wrap gap-1 rounded-lg bg-muted p-1"
    >
      {tabs.map((t) => (
        <button
          key={t.value}
          role="tab"
          type="button"
          aria-selected={t.value === value}
          onClick={() => onChange(t.value)}
          className={cn(
            'rounded-md px-3 py-1.5 text-sm font-medium whitespace-nowrap',
            t.value === value
              ? 'bg-surface text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {t.label}
          {t.count ? <span className="ml-1 text-xs text-muted-foreground">({t.count})</span> : null}
        </button>
      ))}
    </div>
  );
}

export const day = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
    : '';

export const dateTime = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '';

/** Turns snake_case keys into words: "take_down" → "Take down". */
export const words = (key: string) => {
  const s = key.replace(/[._]/g, ' ');
  return s.charAt(0).toUpperCase() + s.slice(1);
};

export type Tone = 'neutral' | 'success' | 'warning' | 'danger' | 'info';

export const STATUS_TONE: Record<string, Tone> = {
  published: 'success',
  live: 'success',
  active: 'success',
  paid: 'success',
  accepted: 'success',
  approved: 'success',
  pending_approval: 'warning',
  pending: 'warning',
  awaiting_payment: 'warning',
  awaiting_verification: 'warning',
  open: 'warning',
  paused: 'neutral',
  draft: 'neutral',
  closed: 'neutral',
  expired: 'neutral',
  ended: 'neutral',
  cancelled: 'neutral',
  rejected: 'danger',
  removed: 'danger',
  failed: 'danger',
  refunded: 'info',
};
