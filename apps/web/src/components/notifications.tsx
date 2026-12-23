'use client';

import { Icon, type IconName } from '@/components/icon';
import { NOTIFICATION_TYPES as N } from '@nearfeeds/constants';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '../lib/api-client';
import { type AppNotification, timeAgo } from '../lib/types';

const ICON: Record<string, IconName> = {
  [N.APPLICATION_RECEIVED]: 'inbox',
  [N.APPLICATION_STATUS]: 'trending-up',
  [N.APPLICATION_ASSIGNED]: 'handshake',
  [N.APPLICATION_WITHDRAWN]: 'undo',
  [N.INTERVIEW_SCHEDULED]: 'calendar',
  [N.INTERVIEW_CANCELLED]: 'x',
  [N.INTERVIEW_FEEDBACK]: 'circle-check',
  [N.POST_COMMENT]: 'message-circle',
  [N.POST_MENTION]: 'tag',
  [N.POST_REPOST]: 'repeat',
  [N.MESSAGE_REQUEST]: 'mail',
  [N.POST_REMOVED]: 'shield',
};

/** One notification row, shared by the bell panel and the notifications page. */
export function NotificationItem({
  n,
  onOpen,
}: {
  n: AppNotification;
  onOpen: (n: AppNotification) => void;
}) {
  return (
    <button
      type="button"
      onClick={() => onOpen(n)}
      className={cn(
        'flex w-full gap-3 rounded-lg px-3 py-3 text-left transition-colors hover:bg-muted',
        !n.readAt && 'bg-primary-soft/50',
      )}
    >
      <span
        aria-hidden
        className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface text-base shadow-sm ring-1 ring-border"
      >
        <Icon name={ICON[n.type] ?? 'bell'} />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-start justify-between gap-2">
          <span className={cn('text-sm', n.readAt ? 'font-medium' : 'font-semibold')}>
            {n.title}
          </span>
          {!n.readAt ? (
            <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary">
              <span className="sr-only">Unread</span>
            </span>
          ) : null}
        </span>
        <span className="line-clamp-2 block text-sm text-muted-foreground">{n.body}</span>
        <span className="mt-0.5 block text-xs text-muted-foreground">{timeAgo(n.createdAt)}</span>
      </span>
    </button>
  );
}

/** Marks a notification read and follows its link. */
export function useOpenNotification(after?: () => void) {
  const router = useRouter();
  return useCallback(
    async (n: AppNotification) => {
      if (!n.readAt) {
        await api('/me/notifications/read', { body: { ids: [n.id] } }).catch(() => undefined);
      }
      after?.();
      if (n.link) router.push(n.link as Route);
    },
    [after, router],
  );
}

/** Bell with an unread count; opens a panel of recent notifications. */
export function NotificationBell() {
  const pathname = usePathname();
  const [unread, setUnread] = useState(0);
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const panel = useRef<HTMLDivElement>(null);

  const refreshCount = useCallback(() => {
    api<{ data: { unread: number } }>('/me/notifications/unread-count').then(
      (r) => setUnread(r.data.unread),
      () => undefined,
    );
  }, []);

  useEffect(() => {
    refreshCount();
    const timer = window.setInterval(refreshCount, 30_000);
    window.addEventListener('focus', refreshCount);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refreshCount);
    };
  }, [refreshCount, pathname]);

  useEffect(() => {
    if (!open) return;
    api<{ data: AppNotification[]; meta: { unread: number } }>('/me/notifications?limit=8').then(
      (r) => {
        setItems(r.data);
        setUnread(r.meta.unread);
      },
      () => setItems([]),
    );
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    const onClick = (e: MouseEvent) => {
      if (panel.current && !panel.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('mousedown', onClick);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('mousedown', onClick);
    };
  }, [open]);

  const close = useCallback(() => {
    setOpen(false);
    refreshCount();
  }, [refreshCount]);
  const openOne = useOpenNotification(close);

  const readAll = async () => {
    const r = await api<{ data: { unread: number } }>('/me/notifications/read', { body: {} });
    setUnread(r.data.unread);
    setItems(
      (list) => list?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? null,
    );
  };

  return (
    <div ref={panel} className="relative">
      <button
        type="button"
        aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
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
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
          <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {unread ? (
          <span className="absolute -top-0.5 -right-0.5 flex h-4.5 min-w-4.5 items-center justify-center rounded-full bg-accent px-1 text-[0.65rem] font-bold text-accent-foreground ring-2 ring-surface">
            {unread > 99 ? '99+' : unread}
          </span>
        ) : null}
      </button>
      {open ? (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute right-0 z-50 mt-2 w-[min(24rem,calc(100vw-2rem))] origin-top-right rounded-xl border border-border bg-surface shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-border px-4 py-3">
            <p className="font-semibold">Notifications</p>
            {unread ? (
              <button
                type="button"
                onClick={() => void readAll()}
                className="text-sm font-medium text-primary hover:underline"
              >
                Mark all as read
              </button>
            ) : null}
          </div>
          <div className="max-h-[26rem] overflow-y-auto p-1.5">
            {items === null ? (
              <div className="space-y-2 p-2">
                {[0, 1, 2].map((i) => (
                  <div key={i} className="h-14 animate-pulse rounded-lg bg-muted" />
                ))}
              </div>
            ) : items.length === 0 ? (
              <div className="px-4 py-10 text-center">
                <p className="text-2xl" aria-hidden>
                  <Icon name="bell" />
                </p>
                <p className="mt-2 text-sm font-medium">You&apos;re all caught up</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  Updates on your applications and hiring show up here.
                </p>
              </div>
            ) : (
              items.map((n) => (
                <NotificationItem key={n.id} n={n} onOpen={(x) => void openOne(x)} />
              ))
            )}
          </div>
          <Link
            href={'/notifications' as Route}
            onClick={() => setOpen(false)}
            className="block border-t border-border px-4 py-3 text-center text-sm font-medium text-primary hover:bg-muted"
          >
            See all notifications
          </Link>
        </div>
      ) : null}
    </div>
  );
}
