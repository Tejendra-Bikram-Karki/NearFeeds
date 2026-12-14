'use client';

import {
  POST_KIND_LABELS,
  REACTION_EMOJI,
  REACTION_LABELS,
  REACTION_TYPES,
  type ReactionType,
} from '@nearfeeds/constants';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import { type FeedPost, timeAgo } from '@/lib/types';
import { Comments } from './comments';
import { KIND_STYLE } from './kind-style';

const LONG = 420;
const REPORT_REASONS = ['Spam or advertising', 'Scam or fake job', 'Harassment or hate', 'Other'];

/** One post: author, area, text, reactions, comments and a small menu. */
export function PostCard({
  post: initial,
  onDeleted,
  expanded = false,
}: {
  post: FeedPost;
  onDeleted?: (id: string) => void;
  expanded?: boolean;
}) {
  const [post, setPost] = useState(initial);
  const [showAll, setShowAll] = useState(expanded);
  const [commentsOpen, setCommentsOpen] = useState(expanded);
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const kind = KIND_STYLE[post.kind];

  const react = async (type: ReactionType | null) => {
    setPicker(false);
    try {
      const res = await api<{ data: FeedPost }>(`/feed/posts/${post.id}/reaction`, {
        method: type ? 'PUT' : 'DELETE',
        ...(type ? { body: { type } } : {}),
      });
      setPost(res.data);
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Could not save your reaction.');
    }
  };

  const remove = async () => {
    setMenu(false);
    await api(`/feed/posts/${post.id}`, { method: 'DELETE' }).then(
      () => onDeleted?.(post.id),
      () => setNotice('Could not delete the post.'),
    );
  };

  const report = async (reason: string) => {
    await api(`/feed/posts/${post.id}/report`, { body: { reason } }).then(
      () => setNotice('Thanks. Our team will review this post.'),
      (e: unknown) => setNotice(e instanceof ApiError ? e.message : 'Could not send the report.'),
    );
    setReporting(false);
  };

  const share = async () => {
    const url = `${window.location.origin}/feed/${post.id}`;
    await navigator.clipboard?.writeText(url).catch(() => undefined);
    setNotice('Link copied.');
  };

  const text = !showAll && post.body.length > LONG ? `${post.body.slice(0, LONG)}…` : post.body;
  const place = [post.area.name, post.distanceKm !== null ? `${post.distanceKm} km away` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      aria-labelledby={`post-${post.id}-author`}
      className="rounded-2xl border border-border bg-surface shadow-sm transition-shadow hover:shadow-md"
    >
      <div className="space-y-3 p-4 sm:p-5">
        <header className="flex items-start gap-3">
          <Link href={`/people/${post.author.id}` as Route} tabIndex={-1} aria-hidden>
            <Avatar id={post.author.id} name={post.author.name} photoId={post.author.avatarId} />
          </Link>
          <div className="min-w-0 flex-1">
            <p id={`post-${post.id}-author`} className="truncate font-semibold">
              <Link href={`/people/${post.author.id}` as Route} className="hover:underline">
                {post.author.name}
              </Link>
            </p>
            {post.author.headline ? (
              <p className="truncate text-sm text-muted-foreground">{post.author.headline}</p>
            ) : null}
            <p className="text-xs text-muted-foreground">
              <span aria-hidden>📍</span> {place} ·{' '}
              <Link href={`/feed/${post.id}` as Route} className="hover:underline">
                {timeAgo(post.createdAt)}
              </Link>
            </p>
          </div>
          <span
            className={cn(
              'inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium',
              kind.badge,
            )}
          >
            <span aria-hidden>{kind.icon}</span>
            {POST_KIND_LABELS[post.kind]}
          </span>
          <div className="relative">
            <button
              type="button"
              aria-label="Post options"
              aria-expanded={menu}
              onClick={() => setMenu((m) => !m)}
              className="rounded-full px-2 py-1 text-muted-foreground hover:bg-muted"
            >
              ⋯
            </button>
            {menu ? (
              <div className="absolute right-0 z-10 mt-1 w-40 overflow-hidden rounded-xl border border-border bg-surface py-1 text-sm shadow-lg">
                <button
                  type="button"
                  className="block w-full px-3 py-2 text-left hover:bg-muted"
                  onClick={() => {
                    setMenu(false);
                    void share();
                  }}
                >
                  Copy link
                </button>
                {post.mine ? (
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left text-danger hover:bg-danger-soft"
                    onClick={() => void remove()}
                  >
                    Delete post
                  </button>
                ) : (
                  <button
                    type="button"
                    className="block w-full px-3 py-2 text-left hover:bg-muted"
                    onClick={() => {
                      setMenu(false);
                      setReporting(true);
                    }}
                  >
                    Report post
                  </button>
                )}
              </div>
            ) : null}
          </div>
        </header>

        <p className="text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words">
          {text}
          {!showAll && post.body.length > LONG ? (
            <button
              type="button"
              onClick={() => setShowAll(true)}
              className="ml-1 font-medium text-primary hover:underline"
            >
              See more
            </button>
          ) : null}
        </p>

        {post.reactionCount || post.commentCount ? (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              {post.reactions.map((r) => (
                <span key={r.type} aria-hidden>
                  {REACTION_EMOJI[r.type]}
                </span>
              ))}
              {post.reactionCount ? (
                <span>
                  {post.reactionCount} {post.reactionCount === 1 ? 'reaction' : 'reactions'}
                </span>
              ) : null}
            </span>
            {post.commentCount ? (
              <button
                type="button"
                className="hover:underline"
                onClick={() => setCommentsOpen(true)}
              >
                {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="relative grid grid-cols-3 border-t border-border px-2 py-1 text-sm font-medium text-muted-foreground">
        <div
          className="relative flex"
          onMouseEnter={() => setPicker(true)}
          onMouseLeave={() => setPicker(false)}
        >
          {picker ? (
            <div
              role="group"
              aria-label="Choose a reaction"
              className="absolute bottom-full left-0 z-10 mb-1 flex gap-1 rounded-full border border-border bg-surface p-1.5 shadow-lg"
            >
              {REACTION_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-label={REACTION_LABELS[t]}
                  title={REACTION_LABELS[t]}
                  onClick={() => void react(t)}
                  className={cn(
                    'rounded-full p-1.5 text-2xl leading-none transition-transform hover:-translate-y-1 hover:scale-125',
                    post.myReaction === t && 'bg-primary-soft',
                  )}
                >
                  {REACTION_EMOJI[t]}
                </button>
              ))}
            </div>
          ) : null}
          <button
            type="button"
            aria-pressed={post.myReaction !== null}
            onClick={() => void react(post.myReaction ? null : 'like')}
            className={cn(
              'flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-muted',
              post.myReaction && 'text-primary',
            )}
          >
            <span aria-hidden>{post.myReaction ? REACTION_EMOJI[post.myReaction] : '👍'}</span>
            {post.myReaction ? REACTION_LABELS[post.myReaction] : 'Like'}
          </button>
          <button
            type="button"
            aria-label="More reactions"
            aria-expanded={picker}
            onClick={() => setPicker(true)}
            className="rounded-lg px-1.5 text-xs hover:bg-muted"
          >
            ▾
          </button>
        </div>
        <button
          type="button"
          aria-expanded={commentsOpen}
          onClick={() => setCommentsOpen((o) => !o)}
          className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-muted"
        >
          <span aria-hidden>💬</span> Comment
        </button>
        {post.mine ? (
          <button
            type="button"
            onClick={() => void share()}
            className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-muted"
          >
            <span aria-hidden>🔗</span> Share
          </button>
        ) : (
          <Link
            href={`/messages/new?to=${post.author.id}` as Route}
            className="flex items-center justify-center gap-1.5 rounded-lg py-2 hover:bg-muted"
          >
            <span aria-hidden>✉️</span> Message
          </Link>
        )}
      </div>

      {reporting ? (
        <div className="space-y-2 border-t border-border p-4">
          <p className="text-sm font-medium">Why are you reporting this post?</p>
          <div className="flex flex-wrap gap-2">
            {REPORT_REASONS.map((r) => (
              <button
                key={r}
                type="button"
                onClick={() => void report(r)}
                className="rounded-full border border-border px-3 py-1.5 text-sm hover:border-primary hover:text-primary"
              >
                {r}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setReporting(false)}
              className="px-2 text-sm text-muted-foreground hover:underline"
            >
              Cancel
            </button>
          </div>
        </div>
      ) : null}

      {notice ? (
        <p role="status" className="border-t border-border px-5 py-2 text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {commentsOpen ? (
        <div className="px-4 pb-4 sm:px-5">
          <Comments
            postId={post.id}
            autoFocus={!expanded}
            onCountChange={(d) => setPost((p) => ({ ...p, commentCount: p.commentCount + d }))}
          />
        </div>
      ) : null}
    </article>
  );
}
