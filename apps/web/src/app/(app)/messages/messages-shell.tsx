'use client';

import { Icon } from '@/components/icon';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, useCallback, useEffect, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { api } from '@/lib/api-client';
import { type ConversationSummary, timeAgo } from '@/lib/types';

type Box = 'inbox' | 'requests';

/** Two panes on wide screens (list and conversation); one at a time on phones. */
export function MessagesShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const atList = pathname === '/messages';
  const [box, setBox] = useState<Box>('inbox');
  const [list, setList] = useState<ConversationSummary[] | null>(null);
  const [requestCount, setRequestCount] = useState(0);
  const [filter, setFilter] = useState('');
  const needle = filter.trim().toLowerCase();
  const shown = needle
    ? list?.filter(
        (c) =>
          c.person.name.toLowerCase().includes(needle) ||
          c.lastMessage?.body.toLowerCase().includes(needle),
      )
    : list;

  const load = useCallback(() => {
    api<{ data: ConversationSummary[] }>(`/me/conversations?box=${box}`).then(
      (r) => setList(r.data),
      () => setList([]),
    );
    api<{ data: ConversationSummary[] }>('/me/conversations?box=requests').then(
      (r) => setRequestCount(r.data.length),
      () => undefined,
    );
  }, [box]);

  useEffect(() => {
    load();
    const t = window.setInterval(load, 10_000);
    window.addEventListener('nf:conversations', load);
    return () => {
      window.clearInterval(t);
      window.removeEventListener('nf:conversations', load);
    };
  }, [load, pathname]);

  return (
    <div className="grid h-[calc(100dvh-14.5rem-env(safe-area-inset-bottom))] min-h-[26rem] md:h-[calc(100dvh-11rem)] grid-cols-[minmax(0,1fr)] overflow-hidden rounded-2xl border border-border bg-surface shadow-sm md:grid-cols-[20rem_minmax(0,1fr)] xl:-mx-16 xl:grid-cols-[22rem_minmax(0,1fr)]">
      <aside
        aria-label="Conversations"
        className={cn(
          'flex min-h-0 flex-col border-border md:border-r',
          !atList && 'hidden md:flex',
        )}
      >
        <div className="border-b border-border p-4">
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-lg font-bold tracking-tight">Messages</h1>
            <Link
              href={'/messages/new' as Route}
              className="inline-flex items-center gap-1 rounded-full bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary-hover"
            >
              <Icon name="pencil" /> New message
            </Link>
          </div>
          <label htmlFor="conversation-filter" className="sr-only">
            Search conversations
          </label>
          <input
            id="conversation-filter"
            type="search"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Search conversations"
            className="mt-3 h-9 w-full rounded-lg border border-border bg-muted/50 px-3 text-sm focus:border-primary focus:bg-surface focus:ring-2 focus:ring-primary/20 focus:outline-none"
          />
          <div
            role="tablist"
            aria-label="Mailbox"
            className="mt-3 flex gap-1 rounded-lg bg-muted p-1"
          >
            {(['inbox', 'requests'] as const).map((b) => (
              <button
                key={b}
                role="tab"
                type="button"
                aria-selected={box === b}
                onClick={() => {
                  setList(null);
                  setBox(b);
                }}
                className={cn(
                  'flex-1 rounded-md px-3 py-1.5 text-sm font-medium',
                  box === b
                    ? 'bg-surface text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )}
              >
                {b === 'inbox' ? 'Inbox' : `Requests${requestCount ? ` (${requestCount})` : ''}`}
              </button>
            ))}
          </div>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {list === null ? <li className="p-4 text-sm text-muted-foreground">Loading…</li> : null}
          {needle && list?.length && shown?.length === 0 ? (
            <li className="p-6 text-center text-sm text-muted-foreground">
              No conversations match “{filter.trim()}”.
            </li>
          ) : null}
          {list?.length === 0 ? (
            <li className="p-6 text-center text-sm text-muted-foreground">
              {box === 'inbox'
                ? 'No conversations yet. Tap New message to write to someone.'
                : 'No message requests. New messages from people you have not written to appear here.'}
            </li>
          ) : null}
          {shown?.map((c) => {
            const active = pathname === `/messages/${c.id}`;
            return (
              <li key={c.id}>
                <Link
                  href={`/messages/${c.id}` as Route}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex gap-3 border-b border-border/60 px-4 py-3 transition-colors hover:bg-muted',
                    active && 'bg-primary-soft/60',
                  )}
                >
                  {active ? (
                    <span aria-hidden className="absolute inset-y-0 left-0 w-1 bg-primary" />
                  ) : null}
                  <span className="relative shrink-0">
                    <Avatar
                      id={c.person.id}
                      name={c.person.name}
                      photoId={c.person.avatarId}
                      className="size-12"
                    />
                    {c.unread ? (
                      <span
                        aria-hidden
                        className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-primary ring-2 ring-surface"
                      />
                    ) : null}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                      <span
                        className={cn('truncate text-sm', c.unread ? 'font-bold' : 'font-medium')}
                      >
                        {c.person.name}
                      </span>
                      <span className="shrink-0 text-xs text-muted-foreground">
                        {timeAgo(c.lastMessageAt)}
                      </span>
                    </span>
                    <span className="flex items-center justify-between gap-2">
                      <span
                        className={cn(
                          'truncate text-sm',
                          c.unread ? 'font-medium text-foreground' : 'text-muted-foreground',
                        )}
                      >
                        {c.lastMessage
                          ? `${c.lastMessage.mine ? 'You: ' : ''}${c.lastMessage.body}`
                          : ''}
                      </span>
                      {c.unread ? (
                        <span className="flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-bold text-primary-foreground">
                          {c.unread}
                          <span className="sr-only"> unread</span>
                        </span>
                      ) : null}
                    </span>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </aside>
      <section className={cn('flex min-h-0 min-w-0 flex-col', atList && 'hidden md:flex')}>
        {children}
      </section>
    </div>
  );
}
