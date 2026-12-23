'use client';

import { Icon } from '@/components/icon';
import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useEffect } from 'react';
import { useApi } from '@/lib/use-api';
import { POINTS_CHANGED, type Points } from './types';

const TABS = [
  { href: '/earn', label: 'For you' },
  { href: '/earn/points', label: 'My points' },
  { href: '/earn/new', label: 'Post a reel' },
] as const;

/** Earn header: tabs, the live points balance, and a friendly closed state. */
export function EarnShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const points = useApi<Points>('/earn/points');
  const reload = points.reload;

  useEffect(() => {
    window.addEventListener(POINTS_CHANGED, reload);
    return () => window.removeEventListener(POINTS_CHANGED, reload);
  }, [reload]);

  if (points.error?.status === 404) {
    return (
      <div className="mx-auto max-w-lg py-16 text-center">
        <p aria-hidden className="text-5xl">
          <Icon name="play" />
        </p>
        <h1 className="mt-4 text-2xl font-semibold tracking-tight">Earn is coming soon</h1>
        <p className="mt-2 text-muted-foreground">
          Watch short videos, share them with friends and collect points. We will open it here soon.
        </p>
        <Link href="/dashboard" className={cn(buttonVariants({ variant: 'outline' }), 'mt-6')}>
          Back to home
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-2">
        <nav aria-label="Earn" className="flex rounded-full bg-muted p-1 text-sm">
          {TABS.map((t) => {
            const on = t.href === '/earn' ? pathname === '/earn' : pathname.startsWith(t.href);
            return (
              <Link
                key={t.href}
                href={t.href as Route}
                aria-current={on ? 'page' : undefined}
                className={cn(
                  'rounded-full px-2.5 py-1.5 font-medium whitespace-nowrap transition sm:px-3.5',
                  on
                    ? 'bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {t.label}
              </Link>
            );
          })}
        </nav>
        <Link
          href={'/earn/points' as Route}
          aria-label={`Points balance: ${points.data?.balance ?? 0}`}
          className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-300 px-3 py-1.5 text-sm font-semibold whitespace-nowrap text-amber-950 shadow-sm sm:px-4"
        >
          <Icon name="coins" />
          {points.data ? points.data.balance.toLocaleString() : '…'} pts
        </Link>
      </div>
      {children}
    </div>
  );
}
