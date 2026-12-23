'use client';

import { Icon } from '@/components/icon';
import { cn } from '@nearfeeds/ui';
import { type ReactNode, useEffect } from 'react';

/** A bottom sheet on phones and a centred panel on larger screens. Escape closes it. */
export function Sheet({
  title,
  onClose,
  children,
  className,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  className?: string;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        onClick={(e) => e.stopPropagation()}
        className={cn(
          'flex max-h-[85dvh] w-full flex-col rounded-t-3xl bg-surface shadow-2xl sm:max-w-md sm:rounded-2xl',
          'nf-sheet-in',
          className,
        )}
      >
        <div className="flex items-center justify-between border-b border-border px-5 py-3">
          <h2 className="font-semibold">{title}</h2>
          <button
            type="button"
            aria-label="Close"
            autoFocus
            onClick={onClose}
            className="rounded-full px-2 py-1 text-lg text-muted-foreground hover:bg-muted"
          >
            <Icon name="x" />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}
