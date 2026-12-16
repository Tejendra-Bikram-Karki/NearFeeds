'use client';

import { cn } from '@nearfeeds/ui';

export interface SortOption<T extends string> {
  value: T;
  label: string;
}

export const NEWEST_OLDEST: SortOption<'newest' | 'oldest'>[] = [
  { value: 'newest', label: 'Newest' },
  { value: 'oldest', label: 'Oldest' },
];

/** A small segmented control for the order of a list. */
export function SortToggle<T extends string>({
  value,
  options,
  onChange,
  label = 'Sort by',
  className,
}: {
  value: T;
  options: SortOption<T>[];
  onChange: (value: T) => void;
  label?: string;
  className?: string;
}) {
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn(
        'inline-flex items-center gap-0.5 rounded-full border border-border bg-surface p-0.5 text-sm shadow-sm',
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(o.value)}
            className={cn(
              'rounded-full px-3 py-1 font-medium whitespace-nowrap transition',
              on
                ? 'bg-gradient-to-r from-primary to-[#8b5cf6] text-white shadow-sm shadow-primary/30'
                : 'text-muted-foreground hover:text-primary',
            )}
          >
            {o.label}
          </button>
        );
      })}
    </div>
  );
}
