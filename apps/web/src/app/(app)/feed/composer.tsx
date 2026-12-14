'use client';

import {
  POST_BODY_MAX,
  POST_KIND_LABELS,
  POST_KIND_PROMPTS,
  POST_KINDS,
  type PostKind,
} from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import { useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import type { FeedPost, Place } from '@/lib/types';
import { AreaPicker } from './area-picker';
import { KIND_STYLE } from './kind-style';

/** Writing a post: pick a kind, write, and post it to the area shown. */
export function Composer({
  me,
  area,
  onPosted,
}: {
  me: { id: string; fullName: string; avatarId?: string | null };
  area: Place | null;
  onPosted: (p: FeedPost) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<PostKind>('update');
  const [body, setBody] = useState('');
  const [postArea, setPostArea] = useState<Place | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const where = postArea ?? area;

  const submit = async () => {
    if (!where) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: FeedPost }>('/feed/posts', {
        body: { kind, body, localityId: where.id },
      });
      onPosted(res.data);
      setBody('');
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not publish your post.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Create a post"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex items-start gap-3">
        <Avatar id={me.id} name={me.fullName} photoId={me.avatarId} />
        {open ? (
          <div className="min-w-0 flex-1 space-y-3">
            <div role="radiogroup" aria-label="Post type" className="flex flex-wrap gap-2">
              {POST_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors',
                    kind === k
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border hover:border-primary hover:text-primary',
                  )}
                >
                  <span aria-hidden>{KIND_STYLE[k].icon}</span>
                  {POST_KIND_LABELS[k]}
                </button>
              ))}
            </div>
            <label htmlFor="post-body" className="sr-only">
              Your post
            </label>
            <textarea
              id="post-body"
              autoFocus
              rows={4}
              maxLength={POST_BODY_MAX}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              placeholder={POST_KIND_PROMPTS[kind]}
              className="w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-[0.95rem] leading-relaxed focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                {changing ? (
                  <div className="w-64">
                    <AreaPicker
                      label="Area for this post"
                      onPick={(p) => {
                        setPostArea(p);
                        setChanging(false);
                      }}
                    />
                  </div>
                ) : (
                  <span>
                    <span aria-hidden>📍</span> Posting to{' '}
                    <strong className="text-foreground">
                      {where ? `${where.name}, ${where.district}` : '…'}
                    </strong>{' '}
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setChanging(true)}
                    >
                      Change
                    </button>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <span className="text-xs text-muted-foreground tabular-nums">
                  {body.length}/{POST_BODY_MAX}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={busy || !body.trim() || !where}
                  onClick={() => void submit()}
                >
                  {busy ? 'Posting…' : 'Post'}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Only the area is shown, never your exact location. Be kind and keep it useful for
              people nearby.
            </p>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="min-w-0 flex-1 space-y-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="h-11 w-full rounded-full border border-border bg-muted/60 px-4 text-left text-sm text-muted-foreground hover:bg-muted"
            >
              Start a post for people near {area?.name ?? 'you'}…
            </button>
            <div className="flex flex-wrap gap-1">
              {POST_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <span aria-hidden>{KIND_STYLE[k].icon}</span>
                  {POST_KIND_LABELS[k]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
