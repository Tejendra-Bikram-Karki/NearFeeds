'use client';

import { Icon } from '@/components/icon';
import { copyText } from '@/lib/clipboard';
import {
  POST_BODY_MAX,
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
import { MentionTextarea, useMentions } from '@/components/mention-textarea';
import { clampText, RichText } from '@/components/rich-text';
import { ApiError, api } from '@/lib/api-client';
import { type FeedPost, type SharedPost, timeAgo } from '@/lib/types';
import { Comments } from './comments';
import { KIND_STYLE } from './kind-style';
import { PostPhotos } from './post-photos';

const LONG = 420;
const REPORT_REASONS = ['Spam or advertising', 'Scam or fake job', 'Harassment or hate', 'Other'];

/** One post: author, area, text, reactions, comments and a small menu. */
export function PostCard({
  post: initial,
  onDeleted,
  onCreated,
  expanded = false,
}: {
  post: FeedPost;
  onDeleted?: (id: string) => void;
  /** A repost I just made, to show at the top of the list. */
  onCreated?: (post: FeedPost) => void;
  expanded?: boolean;
}) {
  const [post, setPost] = useState(initial);
  const [showAll, setShowAll] = useState(expanded);
  const [commentsOpen, setCommentsOpen] = useState(expanded);
  const [picker, setPicker] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [repostMenu, setRepostMenu] = useState(false);
  const [thoughts, setThoughts] = useState<string | null>(null);
  const [reposting, setReposting] = useState(false);
  const mentions = useMentions();
  const kind = KIND_STYLE[post.kind];
  // A plain share (no words or photos of its own) reads as "X reposted this".
  const plainShare = post.isRepost && !post.body && !post.images.length;
  const target = plainShare && post.repostOf ? post.repostOf : post;

  const repost = async (body: string) => {
    setRepostMenu(false);
    setReposting(true);
    try {
      const res = await api<{ data: FeedPost }>('/feed/posts', {
        body: {
          kind: 'update',
          body: mentions.encode(body),
          localityId: target.area.id,
          repostOfId: target.id,
        },
      });
      setThoughts(null);
      mentions.reset();
      setPost((p) => ({ ...p, repostCount: p.repostCount + (plainShare ? 0 : 1) }));
      setNotice('Reposted to your network.');
      onCreated?.(res.data);
    } catch (e) {
      setNotice(e instanceof ApiError ? e.message : 'Could not repost.');
    } finally {
      setReposting(false);
    }
  };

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
    setNotice((await copyText(url)) ? 'Link copied.' : `Copy this link: ${url}`);
  };

  const menuEl = (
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
        <div className="absolute right-0 z-10 mt-1 w-40 overflow-hidden rounded-xl border border-border bg-surface py-1 text-sm shadow-sm">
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
  );

  const clamped = showAll ? { text: post.body, cut: false } : clampText(post.body, LONG);
  const place = [post.area.name, post.distanceKm !== null ? `${post.distanceKm} km away` : null]
    .filter(Boolean)
    .join(' · ');

  return (
    <article
      aria-labelledby={`post-${post.id}-author`}
      className="nf-card overflow-visible transition"
    >
      {plainShare ? (
        <div className="flex items-center gap-1.5 border-b border-border px-4 py-2 text-xs text-muted-foreground sm:px-5">
          <Icon name="repeat" />
          <Link
            href={`/people/${post.author.id}` as Route}
            className="font-semibold hover:underline"
          >
            {post.mine ? 'You' : post.author.name}
          </Link>{' '}
          reposted this · {timeAgo(post.createdAt)}
          <span className="ml-auto">{menuEl}</span>
        </div>
      ) : null}
      <div className="space-y-3 p-4 sm:p-5">
        {plainShare ? (
          post.repostOf ? (
            <SharedBody shared={post.repostOf} full />
          ) : (
            <Unavailable />
          )
        ) : (
          <>
            <header className="flex items-start gap-3">
              <Link href={`/people/${post.author.id}` as Route} tabIndex={-1} aria-hidden>
                <Avatar
                  id={post.author.id}
                  name={post.author.name}
                  photoId={post.author.avatarId}
                  className="size-12 ring-2 ring-primary/10"
                />
              </Link>
              <div className="min-w-0 flex-1">
                <p id={`post-${post.id}-author`} className="truncate leading-tight font-semibold">
                  <Link href={`/people/${post.author.id}` as Route} className="hover:underline">
                    {post.author.name}
                  </Link>
                </p>
                {post.author.headline ? (
                  <p className="truncate text-sm text-muted-foreground">{post.author.headline}</p>
                ) : null}
                <p className="text-xs text-muted-foreground">
                  <Icon name="map-pin" /> {place} ·{' '}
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
                <Icon name={kind.icon} />
                {POST_KIND_LABELS[post.kind]}
              </span>
              {menuEl}
            </header>

            {post.body ? (
              <p className="text-[0.95rem] leading-relaxed whitespace-pre-wrap break-words">
                <RichText text={clamped.text} />
                {clamped.cut ? (
                  <>
                    …
                    <button
                      type="button"
                      onClick={() => setShowAll(true)}
                      className="ml-1 font-medium text-primary hover:underline"
                    >
                      See more
                    </button>
                  </>
                ) : null}
              </p>
            ) : null}
            <PostPhotos ids={post.images} label={`${post.author.name}'s post`} />
            {post.isRepost ? (
              post.repostOf ? (
                <div className="space-y-2 rounded-xl border border-border p-3 sm:p-4">
                  <SharedBody shared={post.repostOf} />
                  <Link
                    href={`/feed/${post.repostOf.id}` as Route}
                    className="inline-block text-xs font-medium text-primary hover:underline"
                  >
                    View original post →
                  </Link>
                </div>
              ) : (
                <Unavailable />
              )
            ) : null}
          </>
        )}

        {post.reactionCount || post.commentCount || post.repostCount ? (
          <div className="flex items-center justify-between text-sm text-muted-foreground">
            <span className="flex items-center gap-1.5">
              {post.reactions.length ? (
                <span aria-hidden className="flex -space-x-1.5">
                  {post.reactions.slice(0, 3).map((r) => (
                    <span
                      key={r.type}
                      className="grid size-5 place-items-center rounded-full bg-surface text-xs ring-2 ring-surface"
                    >
                      {REACTION_EMOJI[r.type]}
                    </span>
                  ))}
                </span>
              ) : null}
              {post.reactionCount ? (
                <span>
                  {post.reactionCount} {post.reactionCount === 1 ? 'reaction' : 'reactions'}
                </span>
              ) : null}
            </span>
            <span className="flex gap-3 text-xs sm:text-sm">
              {post.commentCount ? (
                <button
                  type="button"
                  className="hover:underline"
                  onClick={() => setCommentsOpen(true)}
                >
                  {post.commentCount} {post.commentCount === 1 ? 'comment' : 'comments'}
                </button>
              ) : null}
              {post.repostCount ? (
                <span>
                  {post.repostCount} {post.repostCount === 1 ? 'repost' : 'reposts'}
                </span>
              ) : null}
            </span>
          </div>
        ) : null}
      </div>

      <div className="relative mx-3 grid grid-cols-4 border-t border-border py-1 text-xs font-semibold text-muted-foreground sm:mx-4 sm:text-sm">
        <div
          className="relative flex"
          onMouseEnter={() => setPicker(true)}
          onMouseLeave={() => setPicker(false)}
        >
          {picker ? (
            <div
              role="group"
              aria-label="Choose a reaction"
              className="absolute bottom-full left-0 z-10 mb-1 flex gap-1 rounded-full border border-border bg-surface p-1.5 shadow-sm"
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
            {post.myReaction ? (
              <span aria-hidden>{REACTION_EMOJI[post.myReaction]}</span>
            ) : (
              <Icon name="thumbs-up" />
            )}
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
          className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-2 hover:bg-muted sm:flex-row sm:gap-1.5"
        >
          <Icon name="message-circle" /> Comment
        </button>
        <div className="relative flex">
          <button
            type="button"
            aria-expanded={repostMenu}
            aria-haspopup="menu"
            disabled={reposting}
            onClick={() => setRepostMenu((m) => !m)}
            className="flex flex-1 flex-col items-center justify-center gap-0.5 rounded-lg py-2 hover:bg-muted sm:flex-row sm:gap-1.5"
          >
            <Icon name="repeat" /> Repost
          </button>
          {repostMenu ? (
            <div
              role="menu"
              className="absolute bottom-full left-1/2 z-20 mb-1 w-64 -translate-x-1/2 overflow-hidden rounded-xl border border-border bg-surface py-1 text-left text-sm font-normal text-foreground shadow-sm"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setRepostMenu(false);
                  setThoughts('');
                }}
                className="block w-full px-3 py-2 text-left hover:bg-muted"
              >
                <span className="font-medium">
                  <Icon name="pencil" /> Repost with your thoughts
                </span>
                <span className="block text-xs text-muted-foreground">
                  Add a few words above the post
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => void repost('')}
                className="block w-full px-3 py-2 text-left hover:bg-muted"
              >
                <span className="font-medium">
                  <Icon name="repeat" /> Repost
                </span>
                <span className="block text-xs text-muted-foreground">
                  Share it to your network right away
                </span>
              </button>
            </div>
          ) : null}
        </div>
        {post.mine ? (
          <button
            type="button"
            onClick={() => void share()}
            className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-2 hover:bg-muted sm:flex-row sm:gap-1.5"
          >
            <Icon name="link" /> Copy link
          </button>
        ) : (
          <Link
            href={`/messages/new?to=${post.author.id}` as Route}
            className="flex flex-col items-center justify-center gap-0.5 rounded-lg py-2 hover:bg-muted sm:flex-row sm:gap-1.5"
          >
            <Icon name="mail" /> Message
          </Link>
        )}
      </div>

      {thoughts !== null ? (
        <div className="space-y-2 border-t border-border p-4">
          <label htmlFor={`thoughts-${post.id}`} className="text-sm font-medium">
            Repost with your thoughts
          </label>
          <MentionTextarea
            id={`thoughts-${post.id}`}
            autoFocus
            rows={3}
            maxLength={POST_BODY_MAX}
            value={thoughts}
            onChange={setThoughts}
            onMention={mentions.add}
            placeholder="What do you think about this? Type @ to mention someone."
            className="w-full resize-y rounded-xl border border-border bg-surface px-3 py-2 text-sm focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setThoughts(null)}
              className="rounded-lg px-3 py-1.5 text-sm text-muted-foreground hover:bg-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={reposting}
              onClick={() => void repost(thoughts)}
              className="rounded-lg bg-primary px-3 py-1.5 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {reposting ? 'Posting…' : 'Repost'}
            </button>
          </div>
        </div>
      ) : null}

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

/** The original post inside a repost: author, text and photos. */
function SharedBody({ shared, full = false }: { shared: SharedPost; full?: boolean }) {
  const [more, setMore] = useState(false);
  const clamped = full || more ? { text: shared.body, cut: false } : clampText(shared.body, 260);
  const kind = KIND_STYLE[shared.kind];
  return (
    <div className="space-y-2.5">
      <div className="flex items-start gap-2.5">
        <Avatar
          id={shared.author.id}
          name={shared.author.name}
          photoId={shared.author.avatarId}
          className={full ? undefined : 'size-9 text-xs'}
        />
        <div className="min-w-0 flex-1">
          <p className="truncate font-semibold">{shared.author.name}</p>
          {shared.author.headline ? (
            <p className="truncate text-xs text-muted-foreground">{shared.author.headline}</p>
          ) : null}
          <p className="text-xs text-muted-foreground">
            <Icon name="map-pin" /> {shared.area.name} · {timeAgo(shared.createdAt)}
          </p>
        </div>
        <span
          className={cn(
            'inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium',
            kind.badge,
          )}
        >
          <Icon name={kind.icon} />
          {POST_KIND_LABELS[shared.kind]}
        </span>
      </div>
      {shared.body ? (
        <p className="text-sm leading-relaxed whitespace-pre-wrap break-words">
          <RichText text={clamped.text} />
          {clamped.cut ? (
            <>
              …
              <button
                type="button"
                onClick={() => setMore(true)}
                className="ml-1 font-medium text-primary hover:underline"
              >
                See more
              </button>
            </>
          ) : null}
        </p>
      ) : null}
      <PostPhotos ids={shared.images} label={`${shared.author.name}'s post`} />
    </div>
  );
}

function Unavailable() {
  return (
    <p className="rounded-xl border border-dashed border-border p-4 text-center text-sm text-muted-foreground">
      This post is no longer available.
    </p>
  );
}
