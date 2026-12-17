'use client';

import { MESSAGE_BODY_MAX, MESSAGE_POLL_MS } from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import { quickReplies } from '@/lib/quick-replies';
import type { ChatMessage, ChatMeta, ChatPerson } from '@/lib/types';
import { refreshConversations } from './refresh';

const time = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
const dayLabel = (iso: string) => {
  const d = new Date(iso);
  const today = new Date();
  const yesterday = new Date(Date.now() - 86_400_000);
  if (d.toDateString() === today.toDateString()) return 'Today';
  if (d.toDateString() === yesterday.toDateString()) return 'Yesterday';
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

/** The header above a conversation (or a new one). */
export function ThreadHeader({
  person,
  right,
}: {
  person: ChatPerson | null;
  right?: React.ReactNode;
}) {
  return (
    <header className="flex items-center gap-3 border-b border-border bg-surface/95 px-4 py-3 backdrop-blur">
      <Link
        href={'/messages' as Route}
        className="rounded-full px-2 py-1 text-muted-foreground hover:bg-muted md:hidden"
        aria-label="Back to conversations"
      >
        ←
      </Link>
      {person ? (
        <Link href={`/people/${person.id}` as Route} tabIndex={-1} aria-hidden>
          <Avatar
            id={person.id}
            name={person.name}
            photoId={person.avatarId}
            className="size-11 ring-2 ring-primary/15"
          />
        </Link>
      ) : null}
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-semibold">
          {person ? (
            <Link href={`/people/${person.id}` as Route} className="hover:underline">
              {person.name}
            </Link>
          ) : (
            '…'
          )}
        </h2>
        {person?.headline ? (
          <p className="truncate text-xs text-muted-foreground">{person.headline}</p>
        ) : null}
      </div>
      {person ? (
        <Link
          href={`/people/${person.id}` as Route}
          className="hidden shrink-0 rounded-full border border-border px-3 py-1 text-xs font-semibold hover:border-primary hover:text-primary sm:inline-flex"
        >
          View profile
        </Link>
      ) : null}
      {right}
    </header>
  );
}

/** Text box that sends on Enter (Shift+Enter for a new line). */
export function MessageComposer({
  disabled,
  onSend,
  placeholder = 'Write a message…',
  suggestions = [],
}: {
  disabled?: boolean;
  onSend: (body: string) => Promise<void>;
  placeholder?: string;
  /** Quick replies shown above the box while it is empty. */
  suggestions?: string[];
}) {
  const [text, setText] = useState('');
  const box = useRef<HTMLTextAreaElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async () => {
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true);
    setError(null);
    try {
      await onSend(body);
      setText('');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not send your message.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="border-t border-border bg-surface p-3">
      {!disabled && !text && suggestions.length ? (
        <div
          role="group"
          aria-label="Suggested replies"
          className="mb-2 flex gap-2 overflow-x-auto"
        >
          {suggestions.map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => {
                setText(s);
                box.current?.focus();
              }}
              className="shrink-0 rounded-full border border-primary/40 px-3 py-1 text-sm text-primary hover:bg-primary-soft"
            >
              {s}
            </button>
          ))}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="mb-2 text-sm text-danger">
          {error}
        </p>
      ) : null}
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void send();
        }}
      >
        <label htmlFor="message-body" className="sr-only">
          Message
        </label>
        <textarea
          ref={box}
          id="message-body"
          rows={1}
          disabled={disabled}
          maxLength={MESSAGE_BODY_MAX}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void send();
            }
          }}
          placeholder={placeholder}
          className="max-h-40 min-h-11 flex-1 resize-none rounded-2xl border border-border bg-surface px-4 py-2.5 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none disabled:bg-muted"
        />
        <Button
          type="submit"
          disabled={disabled || busy || !text.trim()}
          className="h-11 gap-1.5 rounded-full px-5 shadow-md shadow-primary/25"
        >
          Send
          <span aria-hidden>➤</span>
        </Button>
      </form>
    </div>
  );
}

/** One conversation: messages with day separators, live updates, requests and blocking. */
export function Thread({ conversationId }: { conversationId: string }) {
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [meta, setMeta] = useState<ChatMeta | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [menu, setMenu] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const lastId = useRef<string | null>(null);

  const scrollDown = () =>
    requestAnimationFrame(() => bottom.current?.scrollIntoView({ block: 'end' }));

  const loadLatest = useCallback(async () => {
    try {
      const r = await api<{ data: ChatMessage[]; meta: ChatMeta }>(
        `/me/conversations/${conversationId}/messages`,
      );
      setMessages(r.data);
      setMeta(r.meta);
      lastId.current = r.data.at(-1)?.id ?? null;
      refreshConversations();
      scrollDown();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load this conversation.');
    }
  }, [conversationId]);

  const poll = useCallback(async () => {
    if (!lastId.current) return void loadLatest();
    const r = await api<{ data: ChatMessage[]; meta: ChatMeta }>(
      `/me/conversations/${conversationId}/messages?after=${lastId.current}`,
    ).catch(() => null);
    if (!r) return;
    setMeta(r.meta);
    if (r.data.length) {
      setMessages((prev) => [
        ...(prev ?? []),
        ...r.data.filter((m) => !prev?.some((p) => p.id === m.id)),
      ]);
      lastId.current = r.data.at(-1)!.id;
      refreshConversations();
      scrollDown();
    }
  }, [conversationId, loadLatest]);

  useEffect(() => {
    queueMicrotask(() => void loadLatest());
  }, [loadLatest]);

  useEffect(() => {
    const t = window.setInterval(() => void poll(), MESSAGE_POLL_MS);
    return () => window.clearInterval(t);
  }, [poll]);

  const loadOlder = async () => {
    const first = messages?.[0];
    if (!first) return;
    const r = await api<{ data: ChatMessage[]; meta: ChatMeta }>(
      `/me/conversations/${conversationId}/messages?before=${first.id}`,
    );
    setMessages((prev) => [...r.data, ...(prev ?? [])]);
    setMeta((m) => (m ? { ...m, hasOlder: r.meta.hasOlder } : r.meta));
  };

  const send = async (body: string) => {
    const r = await api<{ data: ChatMessage }>(`/me/conversations/${conversationId}/messages`, {
      body: { body },
    });
    setMessages((prev) => [...(prev ?? []), r.data]);
    lastId.current = r.data.id;
    setMeta((m) => (m ? { ...m, isRequest: false } : m));
    refreshConversations();
    scrollDown();
  };

  const setBlocked = async (block: boolean) => {
    setMenu(false);
    if (!meta) return;
    await (
      block
        ? api('/me/blocks', { body: { userId: meta.person.id } })
        : api(`/me/blocks/${meta.person.id}`, { method: 'DELETE' })
    ).catch(() => setError('Could not update the block.'));
    refreshConversations();
    await loadLatest();
  };

  if (error && !messages) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-center text-sm text-muted-foreground">
        {error}
      </div>
    );
  }

  const lastMine = [...(messages ?? [])].reverse().find((m) => m.mine);
  const seen =
    lastMine && meta?.otherReadAt && new Date(meta.otherReadAt) >= new Date(lastMine.createdAt);

  return (
    <>
      <ThreadHeader
        person={meta?.person ?? null}
        right={
          meta ? (
            <div className="relative">
              <button
                type="button"
                aria-label="Conversation options"
                aria-expanded={menu}
                onClick={() => setMenu((m) => !m)}
                className="rounded-full px-2.5 py-1 text-muted-foreground hover:bg-muted"
              >
                ⋯
              </button>
              {menu ? (
                <div className="absolute right-0 z-10 mt-1 w-44 overflow-hidden rounded-xl border border-border bg-surface py-1 text-sm shadow-lg">
                  <button
                    type="button"
                    onClick={() => void setBlocked(!meta.blockedByMe)}
                    className="block w-full px-3 py-2 text-left text-danger hover:bg-danger-soft"
                  >
                    {meta.blockedByMe ? 'Unblock' : 'Block'} {meta.person.name.split(' ')[0]}
                  </button>
                </div>
              ) : null}
            </div>
          ) : null
        }
      />
      <div
        className="nf-chat-bg min-h-0 flex-1 overflow-y-auto px-4 py-4 sm:px-6"
        aria-live="polite"
      >
        {meta?.hasOlder ? (
          <div className="mb-3 text-center">
            <Button size="sm" variant="ghost" onClick={() => void loadOlder()}>
              Load earlier messages
            </Button>
          </div>
        ) : null}
        {messages === null ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
        <ol className="space-y-1.5">
          {messages?.map((m, i) => {
            const prev = messages[i - 1];
            const newDay = !prev || dayLabel(prev.createdAt) !== dayLabel(m.createdAt);
            const grouped = prev && !newDay && prev.mine === m.mine;
            return (
              <li key={m.id}>
                {newDay ? (
                  <p className="my-4 flex items-center gap-3 text-xs font-medium text-muted-foreground">
                    <span aria-hidden className="h-px flex-1 bg-border" />
                    <span className="rounded-full border border-border bg-surface px-3 py-0.5">
                      {dayLabel(m.createdAt)}
                    </span>
                    <span aria-hidden className="h-px flex-1 bg-border" />
                  </p>
                ) : null}
                <div
                  className={cn(
                    'flex items-end gap-2',
                    m.mine ? 'justify-end' : 'justify-start',
                    !grouped && 'mt-3',
                  )}
                >
                  {!m.mine && meta ? (
                    grouped ? (
                      <span aria-hidden className="w-8 shrink-0" />
                    ) : (
                      <Avatar
                        id={meta.person.id}
                        name={meta.person.name}
                        photoId={meta.person.avatarId}
                        className="size-8 text-[0.65rem]"
                      />
                    )
                  ) : null}
                  <div
                    className={cn(
                      'max-w-[78%] rounded-2xl px-3.5 py-2 text-sm shadow-sm',
                      m.mine
                        ? 'rounded-br-md bg-gradient-to-br from-primary to-[#8257ff] text-primary-foreground shadow-primary/20'
                        : 'rounded-bl-md border border-border bg-surface',
                    )}
                  >
                    <p className="whitespace-pre-wrap break-words">{m.body}</p>
                    <p
                      className={cn(
                        'mt-0.5 text-right text-[0.65rem]',
                        m.mine ? 'text-primary-foreground/75' : 'text-muted-foreground',
                      )}
                    >
                      {time(m.createdAt)}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ol>
        {seen ? <p className="mt-1 text-right text-xs text-muted-foreground">Seen</p> : null}
        <div ref={bottom} />
      </div>
      {meta?.isRequest && !meta.blockedByMe ? (
        <div className="border-t border-border bg-primary-soft/50 px-4 py-3 text-sm">
          <strong>{meta.person.name}</strong> wants to message you. Reply to accept, or{' '}
          <button
            type="button"
            className="font-medium text-danger hover:underline"
            onClick={() => void setBlocked(true)}
          >
            block them
          </button>
          .
        </div>
      ) : null}
      {meta?.blockedByMe ? (
        <div className="border-t border-border bg-muted px-4 py-3 text-sm">
          You blocked {meta.person.name}. They cannot message you.{' '}
          <button
            type="button"
            className="font-medium text-primary hover:underline"
            onClick={() => void setBlocked(false)}
          >
            Unblock
          </button>
        </div>
      ) : null}
      {meta && !meta.canSend && !meta.blockedByMe ? (
        <p className="border-t border-border px-4 py-3 text-sm text-muted-foreground">
          You cannot reply to this conversation.
        </p>
      ) : null}
      <MessageComposer
        disabled={!meta?.canSend}
        onSend={send}
        suggestions={
          messages?.length && !messages[messages.length - 1]!.mine
            ? quickReplies(messages[messages.length - 1]!.body)
            : []
        }
      />
    </>
  );
}
