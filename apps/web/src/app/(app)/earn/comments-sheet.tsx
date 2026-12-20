'use client';

import { EARN_RULES } from '@nearfeeds/constants';
import { Alert, Button } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import { Sheet } from '@/components/sheet';
import type { ReelComment } from './types';

const ago = (iso: string) => {
  const s = Math.max(1, Math.round((Date.now() - new Date(iso).getTime()) / 1000));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
};

export function CommentsSheet({
  reelId,
  count,
  onCount,
  onClose,
}: {
  reelId: string;
  count: number;
  onCount: (n: number) => void;
  onClose: () => void;
}) {
  const [items, setItems] = useState<ReelComment[] | null>(null);
  const [next, setNext] = useState<string | null>(null);
  const [body, setBody] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = async (before?: string) => {
    try {
      const res = await api<{ data: ReelComment[]; meta: { nextBefore: string | null } }>(
        `/earn/reels/${reelId}/comments${before ? `?before=${before}` : ''}`,
      );
      setItems((prev) => (before ? [...(prev ?? []), ...res.data] : res.data));
      setNext(res.meta.nextBefore);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load comments.');
    }
  };

  useEffect(() => {
    queueMicrotask(() => void load());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load once per reel
  }, [reelId]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const text = body.trim();
    if (!text) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: ReelComment }>(`/earn/reels/${reelId}/comments`, {
        body: { body: text },
      });
      setItems((prev) => [res.data, ...(prev ?? [])]);
      setBody('');
      onCount(count + 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not post your comment.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    try {
      await api(`/earn/comments/${id}`, { method: 'DELETE' });
      setItems((prev) => prev?.filter((c) => c.id !== id) ?? null);
      onCount(count - 1);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not delete the comment.');
    }
  };

  return (
    <Sheet title={`Comments${count ? ` (${count})` : ''}`} onClose={onClose}>
      <div className="min-h-40 flex-1 overflow-y-auto px-5 py-3">
        {items === null && !error ? (
          <p className="text-sm text-muted-foreground">Loading…</p>
        ) : null}
        {items?.length === 0 ? (
          <p className="py-8 text-center text-sm text-muted-foreground">
            No comments yet. Start the conversation.
          </p>
        ) : null}
        <ul className="space-y-4">
          {items?.map((c) => (
            <li key={c.id} className="flex gap-3">
              <Avatar
                id={c.author.id}
                name={c.author.name}
                photoId={c.author.avatarId}
                className="size-8 text-xs"
              />
              <div className="min-w-0 flex-1">
                <p className="text-sm">
                  <Link
                    href={`/people/${c.author.id}` as Route}
                    className="font-semibold hover:underline"
                  >
                    {c.author.name}
                  </Link>{' '}
                  <span className="text-xs text-muted-foreground">{ago(c.createdAt)}</span>
                </p>
                <p className="text-sm break-words whitespace-pre-line">{c.body}</p>
              </div>
              {c.canDelete ? (
                <button
                  type="button"
                  onClick={() => void remove(c.id)}
                  aria-label="Delete comment"
                  className="self-start text-xs text-muted-foreground hover:text-danger"
                >
                  Delete
                </button>
              ) : null}
            </li>
          ))}
        </ul>
        {next ? (
          <Button variant="ghost" size="sm" className="mt-3" onClick={() => void load(next)}>
            Show older comments
          </Button>
        ) : null}
      </div>
      <form onSubmit={(e) => void send(e)} className="space-y-2 border-t border-border p-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="flex gap-2">
          <label htmlFor={`comment-${reelId}`} className="sr-only">
            Add a comment
          </label>
          <input
            id={`comment-${reelId}`}
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={EARN_RULES.commentMax}
            placeholder="Add a comment…"
            className="h-10 min-w-0 flex-1 rounded-full border border-border bg-background px-4 text-sm focus:ring-2 focus:ring-primary/40 focus:outline-none"
          />
          <Button type="submit" disabled={busy || !body.trim()}>
            Post
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
