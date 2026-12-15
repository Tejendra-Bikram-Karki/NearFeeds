'use client';

import { COMMENT_BODY_MAX } from '@nearfeeds/constants';
import { Button } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar } from '@/components/avatar';
import { MentionTextarea, useMentions } from '@/components/mention-textarea';
import { RichText } from '@/components/rich-text';
import { ApiError, api } from '@/lib/api-client';
import { useApi } from '@/lib/use-api';
import { type FeedComment, timeAgo } from '@/lib/types';

/** Comments under a post, oldest first, with a box to add one. */
export function Comments({
  postId,
  onCountChange,
  autoFocus,
}: {
  postId: string;
  onCountChange: (delta: number) => void;
  autoFocus?: boolean;
}) {
  const list = useApi<FeedComment[]>(`/feed/posts/${postId}/comments`);
  const [added, setAdded] = useState<FeedComment[]>([]);
  const [removed, setRemoved] = useState<Set<string>>(new Set());
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mentions = useMentions();

  const all = [...(list.data ?? []), ...added].filter((c) => !removed.has(c.id));

  const submit = async () => {
    if (!text.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: FeedComment }>(`/feed/posts/${postId}/comments`, {
        body: { body: mentions.encode(text) },
      });
      setAdded((a) => [...a, res.data]);
      setText('');
      mentions.reset();
      onCountChange(1);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not post your comment.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    await api(`/feed/posts/${postId}/comments/${id}`, { method: 'DELETE' }).then(
      () => {
        setRemoved((s) => new Set(s).add(id));
        onCountChange(-1);
      },
      () => setError('Could not delete the comment.'),
    );
  };

  return (
    <div className="space-y-3 border-t border-border pt-3">
      {list.data === null && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading comments…</p>
      ) : null}
      <ul className="space-y-3">
        {all.map((c) => (
          <li key={c.id} className="flex gap-2.5">
            <Link href={`/people/${c.author.id}` as Route} tabIndex={-1} aria-hidden>
              <Avatar
                id={c.author.id}
                name={c.author.name}
                photoId={c.author.avatarId}
                className="size-8 text-xs"
              />
            </Link>
            <div className="min-w-0 flex-1 rounded-2xl bg-muted px-3.5 py-2">
              <div className="flex items-baseline justify-between gap-2">
                <Link
                  href={`/people/${c.author.id}` as Route}
                  className="truncate text-sm font-semibold hover:underline"
                >
                  {c.author.name}
                </Link>
                <span className="shrink-0 text-xs text-muted-foreground">
                  {timeAgo(c.createdAt)}
                </span>
              </div>
              {c.author.headline ? (
                <p className="truncate text-xs text-muted-foreground">{c.author.headline}</p>
              ) : null}
              <p className="mt-1 text-sm whitespace-pre-wrap break-words">
                <RichText text={c.body} />
              </p>
              {c.canDelete ? (
                <button
                  type="button"
                  onClick={() => void remove(c.id)}
                  className="mt-1 text-xs text-muted-foreground hover:text-danger"
                >
                  Delete
                </button>
              ) : null}
            </div>
          </li>
        ))}
      </ul>
      <form
        className="flex items-end gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        <label htmlFor={`comment-${postId}`} className="sr-only">
          Write a comment
        </label>
        <MentionTextarea
          id={`comment-${postId}`}
          rows={1}
          autoFocus={autoFocus}
          value={text}
          maxLength={COMMENT_BODY_MAX}
          onChange={setText}
          onMention={mentions.add}
          wrapperClassName="flex-1"
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              void submit();
            }
          }}
          placeholder="Write a comment…"
          className="min-h-10 w-full resize-none rounded-2xl border border-border bg-surface px-3.5 py-2 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
        />
        <Button type="submit" size="sm" disabled={busy || !text.trim()}>
          Reply
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
