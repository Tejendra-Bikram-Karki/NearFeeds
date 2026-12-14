'use client';

import { MESSAGE_BADGE_POLL_MS } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import { api } from '../lib/api-client';

/** Chat icon in the header with the number of conversations that have something new. */
export function MessagesBadge() {
  const pathname = usePathname();
  const [count, setCount] = useState(0);
  const refresh = useCallback(() => {
    api<{ data: { count: number } }>('/me/conversations/unread-count').then(
      (r) => setCount(r.data.count),
      () => undefined,
    );
  }, []);
  useEffect(() => {
    refresh();
    const t = window.setInterval(refresh, MESSAGE_BADGE_POLL_MS);
    window.addEventListener('focus', refresh);
    window.addEventListener('nf:conversations', refresh);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('nf:conversations', refresh);
    };
  }, [refresh, pathname]);

  return (
    <Link
      href={'/messages' as Route}
      aria-label={count ? `Messages, ${count} unread` : 'Messages'}
      className="relative flex size-9 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
    >
      <svg
        aria-hidden
        viewBox="0 0 24 24"
        className="size-5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
      {count ? (
        <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-[0.65rem] font-bold text-accent-foreground ring-2 ring-surface">
          {count > 99 ? '99+' : count}
        </span>
      ) : null}
    </Link>
  );
}
