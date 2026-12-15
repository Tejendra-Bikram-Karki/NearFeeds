'use client';

import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useId, useState } from 'react';
import { Avatar } from '@/components/avatar';
import type { PersonSuggestion } from '@/components/mention-textarea';
import { api } from '@/lib/api-client';
import { OPENERS } from '@/lib/quick-replies';
import type { ChatPerson } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { refreshConversations } from '../refresh';
import { MessageComposer, ThreadHeader } from '../thread';

interface Target {
  conversationId: string | null;
  person: ChatPerson;
  canMessage: boolean;
}

/** Writing to someone for the first time. Opens the existing conversation if there is one. */
export function NewConversation({ to }: { to: string }) {
  const router = useRouter();
  const valid = /^[0-9a-f-]{36}$/i.test(to);
  const target = useApi<Target>(valid ? `/me/conversations/with/${to}` : null);

  useEffect(() => {
    if (target.data?.conversationId) {
      router.replace(`/messages/${target.data.conversationId}` as Route);
    }
  }, [target.data, router]);

  if (!to) return <PeoplePicker />;
  if (!valid || target.error) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
        {target.error?.message ?? 'Choose someone to message from the feed.'}
      </div>
    );
  }

  const t = target.data;
  return (
    <>
      <ThreadHeader person={t?.person ?? null} />
      <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        {t ? (
          t.canMessage ? (
            <>
              <p className="font-semibold">Start a conversation with {t.person.name}</p>
              <p className="max-w-sm text-sm text-muted-foreground">
                Your first message arrives as a request. Introduce yourself and say why you are
                writing.
              </p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">You cannot message this person.</p>
          )
        ) : (
          <p className="text-sm text-muted-foreground">Loading…</p>
        )}
      </div>
      <MessageComposer
        disabled={!t?.canMessage}
        placeholder={t ? `Write to ${t.person.name.split(' ')[0]}…` : 'Write a message…'}
        suggestions={OPENERS}
        onSend={async (body) => {
          const r = await api<{ data: { conversationId: string } }>('/me/conversations', {
            body: { userId: to, body },
          });
          refreshConversations();
          router.replace(`/messages/${r.data.conversationId}` as Route);
        }}
      />
    </>
  );
}

/** "To:" search: find someone by name, with people you already talk to first. */
function PeoplePicker() {
  const router = useRouter();
  const listId = useId();
  const [q, setQ] = useState('');
  const [people, setPeople] = useState<PersonSuggestion[] | null>(null);
  const [active, setActive] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(() => {
      api<{ data: PersonSuggestion[] }>(`/people/suggest?q=${encodeURIComponent(q.trim())}`).then(
        (r) => {
          if (cancelled) return;
          setPeople(r.data);
          setActive(0);
        },
        () => !cancelled && setPeople([]),
      );
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [q]);

  const choose = (p: PersonSuggestion) => router.replace(`/messages/new?to=${p.id}` as Route);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex items-center gap-2 border-b border-border px-4 py-3">
        <Link
          href={'/messages' as Route}
          className="rounded-full px-2 py-1 text-muted-foreground hover:bg-muted md:hidden"
          aria-label="Back to conversations"
        >
          ←
        </Link>
        <h2 className="font-semibold">New message</h2>
      </div>
      <div className="border-b border-border px-4 py-3">
        <label htmlFor="people-search" className="text-sm font-medium">
          To
        </label>
        <input
          id="people-search"
          autoFocus
          role="combobox"
          aria-expanded={!!people?.length}
          aria-controls={listId}
          aria-activedescendant={people?.length ? `${listId}-${active}` : undefined}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (!people?.length) return;
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              const step = e.key === 'ArrowDown' ? 1 : -1;
              setActive((i) => (i + step + people.length) % people.length);
            }
            if (e.key === 'Enter') {
              e.preventDefault();
              choose(people[active]!);
            }
          }}
          placeholder="Type a name"
          autoComplete="off"
          className="mt-1 h-11 w-full rounded-xl border border-border bg-surface px-3.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
        />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {people === null ? (
          <p className="p-4 text-sm text-muted-foreground">Loading…</p>
        ) : people.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">
            {q.trim()
              ? `No one called "${q.trim()}". Try another spelling.`
              : 'Type a name to find someone on NearFeeds.'}
          </p>
        ) : (
          <>
            <p className="px-4 pt-3 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
              {q.trim() ? 'People' : 'Recent'}
            </p>
            <ul id={listId} role="listbox" aria-label="People">
              {people.map((p, i) => (
                <li
                  key={p.id}
                  id={`${listId}-${i}`}
                  role="option"
                  aria-selected={i === active}
                  onClick={() => choose(p)}
                  onMouseEnter={() => setActive(i)}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 px-4 py-2.5',
                    i === active && 'bg-muted',
                  )}
                >
                  <Avatar id={p.id} name={p.name} photoId={p.avatarId} className="size-10" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium">{p.name}</span>
                    {p.headline ? (
                      <span className="block truncate text-xs text-muted-foreground">
                        {p.headline}
                      </span>
                    ) : null}
                  </span>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </div>
  );
}
