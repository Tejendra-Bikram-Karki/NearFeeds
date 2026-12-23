'use client';

import { Icon } from '@/components/icon';
import { Alert, Button, Card, cn } from '@nearfeeds/ui';
import { useEffect, useState } from 'react';
import { NotificationItem, useOpenNotification } from '../../../components/notifications';
import { api } from '../../../lib/api-client';
import type { AppNotification } from '../../../lib/types';

type Page = { data: AppNotification[]; meta: { nextCursor: string | null; unread: number } };

/** Every notification, newest first, with an unread filter. */
export function NotificationsList() {
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [unread, setUnread] = useState(0);
  const [onlyUnread, setOnlyUnread] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const open = useOpenNotification();

  const apply = (r: Page, append: boolean) => {
    setItems((prev) => (append ? [...(prev ?? []), ...r.data] : r.data));
    setCursor(r.meta.nextCursor);
    setUnread(r.meta.unread);
  };
  const fail = () => setError('Could not load your notifications.');
  const more = (after: string) =>
    api<Page>(`/me/notifications?limit=30&cursor=${after}`).then((r) => apply(r, true), fail);

  useEffect(() => {
    api<Page>('/me/notifications?limit=30').then(
      (r) => {
        setItems(r.data);
        setCursor(r.meta.nextCursor);
        setUnread(r.meta.unread);
      },
      () => setError('Could not load your notifications.'),
    );
  }, []);

  const readAll = async () => {
    await api('/me/notifications/read', { body: {} });
    setUnread(0);
    setItems(
      (list) => list?.map((n) => ({ ...n, readAt: n.readAt ?? new Date().toISOString() })) ?? null,
    );
  };

  const shown = items?.filter((n) => !onlyUnread || !n.readAt);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Notifications</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Updates on your applications, interviews and the people you hire. Important ones are
            emailed too.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div
            role="group"
            aria-label="Show"
            className="inline-flex rounded-lg border border-border bg-surface p-0.5"
          >
            {[false, true].map((u) => (
              <button
                key={String(u)}
                type="button"
                aria-pressed={onlyUnread === u}
                onClick={() => setOnlyUnread(u)}
                className={cn(
                  'rounded-md px-3 py-1.5 text-sm font-medium transition-colors',
                  onlyUnread === u ? 'bg-primary text-primary-foreground' : 'text-muted-foreground',
                )}
              >
                {u ? `Unread${unread ? ` (${unread})` : ''}` : 'All'}
              </button>
            ))}
          </div>
          {unread ? (
            <Button variant="outline" size="sm" onClick={() => void readAll()}>
              Mark all as read
            </Button>
          ) : null}
        </div>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      <Card className="p-2 sm:p-3">
        {shown === undefined ? (
          <div className="space-y-2">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-16 animate-pulse rounded-lg bg-muted" />
            ))}
          </div>
        ) : shown.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-3xl" aria-hidden>
              <Icon name="bell" />
            </p>
            <p className="mt-2 font-medium">
              {onlyUnread ? "You're all caught up" : 'No notifications yet'}
            </p>
            <p className="mt-1 text-sm text-muted-foreground">
              When something happens with your applications or hiring, it shows up here.
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            {shown.map((n) => (
              <NotificationItem key={n.id} n={n} onOpen={(x) => void open(x)} />
            ))}
          </div>
        )}
        {cursor ? (
          <div className="p-2 text-center">
            <Button variant="ghost" size="sm" onClick={() => void more(cursor)}>
              Load more
            </Button>
          </div>
        ) : null}
      </Card>
    </div>
  );
}
