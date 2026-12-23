'use client';

import { Icon, type IconName } from '@/components/icon';
import { copyText } from '@/lib/clipboard';
import { compactCount } from '@nearfeeds/constants';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { ApiError, api } from '@/lib/api-client';
import { CommentsSheet } from './comments-sheet';
import { ReportSheet } from './report-sheet';
import { ShareSheet } from './share-sheet';
import { Sheet } from '@/components/sheet';
import { POINTS_CHANGED, type Reel, type ReelCounts, type ViewResult } from './types';

type Toast = (message: string) => void;

/**
 * Counts a watch session for a reel while it is on screen. Sponsored reels the
 * member can earn from claim their points once the video has actually played
 * long enough; the server checks the time again by its own clock.
 */
function useWatch(reel: Reel, active: boolean, video: HTMLVideoElement | null, toast: Toast) {
  const viewId = useRef<string | null>(null);
  const played = useRef(0);
  const done = useRef(false);
  const claiming = useRef(false);
  const retry = useRef<() => void>(() => undefined);
  const [progress, setProgress] = useState(0);
  const [earned, setEarned] = useState(reel.sponsored?.rewarded ?? false);
  const earnable = Boolean(reel.sponsored?.canEarn) && !earned;
  const minMs = reel.sponsored?.minWatchMs ?? 10_000;

  const claim = useCallback(async () => {
    if (!viewId.current || claiming.current || done.current) return;
    claiming.current = true;
    try {
      const res = await api<{ data: ViewResult }>(`/earn/views/${viewId.current}/complete`, {
        body: { watchedMs: Math.round(played.current) },
      });
      const r = res.data;
      if (r.reason === 'too_soon' && r.remainingMs) {
        claiming.current = false;
        window.setTimeout(() => retry.current(), r.remainingMs + 250);
        return;
      }
      done.current = true;
      if (r.awarded > 0) {
        setEarned(true);
        toast(`+${r.awarded} points · balance ${r.balance}`);
        window.dispatchEvent(new Event(POINTS_CHANGED));
      } else if (r.reason === 'daily_cap') {
        toast('You reached today’s points limit. Come back tomorrow.');
      }
    } catch {
      claiming.current = false;
    }
  }, [toast]);

  useEffect(() => {
    retry.current = () => void claim();
  }, [claim]);

  // Start a session the first time the reel is on screen.
  useEffect(() => {
    if (!active || viewId.current) return;
    let live = true;
    api<{ data: { viewId: string } }>(`/earn/reels/${reel.id}/views`, { method: 'POST' }).then(
      (res) => {
        if (live) viewId.current = res.data.viewId;
      },
      () => undefined,
    );
    return () => {
      live = false;
    };
  }, [active, reel.id]);

  // Count real playing time while on screen.
  useEffect(() => {
    if (!active || !video) return;
    const tick = 250;
    const timer = window.setInterval(() => {
      if (video.paused || video.readyState < 3) return;
      played.current += tick;
      if (earnable) {
        setProgress(Math.min(1, played.current / minMs));
        if (played.current >= minMs) void claim();
      }
    }, tick);
    return () => window.clearInterval(timer);
  }, [active, video, earnable, minMs, claim]);

  // Regular reels: close the session when the member scrolls on.
  useEffect(() => {
    if (active || !viewId.current || done.current || reel.sponsored) return;
    done.current = true;
    void api(`/earn/views/${viewId.current}/complete`, {
      body: { watchedMs: Math.round(played.current) },
    }).catch(() => undefined);
  }, [active, reel.sponsored]);

  return { progress, earned, earnable };
}

function RailButton({
  label,
  icon,
  count,
  pressed,
  onClick,
}: {
  label: string;
  icon: IconName;
  count?: number;
  pressed?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-pressed={pressed}
      onClick={(e) => {
        e.stopPropagation();
        onClick();
      }}
      className="group flex flex-col items-center gap-1 text-white"
    >
      <span
        aria-hidden
        className={cn(
          'flex size-12 items-center justify-center rounded-full bg-black/35 text-2xl transition group-hover:bg-black/55 group-active:scale-90',
          pressed && 'bg-white/20',
        )}
      >
        <Icon
          name={icon}
          className={cn(icon === 'heart' && pressed && 'fill-current text-red-500')}
        />
      </span>
      {count !== undefined ? (
        <span className="text-xs font-semibold drop-shadow">{compactCount(count)}</span>
      ) : null}
    </button>
  );
}

/** One full-height reel: the video, its caption and the action rail. */
export function ReelCard({
  reel: initial,
  active,
  muted,
  onMutedChange,
  onRemoved,
  toast,
}: {
  reel: Reel;
  active: boolean;
  muted: boolean;
  onMutedChange: (muted: boolean) => void;
  onRemoved: (id: string) => void;
  toast: Toast;
}) {
  const [reel, setReel] = useState(initial);
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const [paused, setPaused] = useState(false);
  const [failed, setFailed] = useState(false);
  const [heart, setHeart] = useState(0);
  const [sheet, setSheet] = useState<'comments' | 'share' | 'report' | 'more' | null>(null);
  const [expanded, setExpanded] = useState(false);
  const lastTap = useRef(0);
  const { progress, earned, earnable } = useWatch(reel, active, video, toast);

  // Play only the reel on screen.
  useEffect(() => {
    if (!video) return;
    if (active && !paused) {
      video.play().catch(() => {
        // Autoplay with sound can be refused: fall back to muted.
        if (!video.muted) {
          onMutedChange(true);
          video.muted = true;
          void video.play().catch(() => setPaused(true));
        }
      });
    } else {
      video.pause();
    }
  }, [active, paused, video, onMutedChange]);

  useEffect(() => {
    if (!active) queueMicrotask(() => setPaused(false));
  }, [active]);

  const setCounts = (data: { counts: ReelCounts; liked: boolean; reposted: boolean }) =>
    setReel((r) => ({ ...r, ...data }));

  const like = async (on = !reel.liked) => {
    setReel((r) => ({
      ...r,
      liked: on,
      counts: { ...r.counts, likes: Math.max(0, r.counts.likes + (on ? 1 : -1)) },
    }));
    try {
      const res = await api<{
        data: { counts: ReelCounts; liked: boolean; reposted: boolean };
      }>(`/earn/reels/${reel.id}/like`, { method: on ? 'POST' : 'DELETE' });
      setCounts(res.data);
    } catch (e) {
      setReel(reel);
      toast(e instanceof ApiError ? e.message : 'Could not save your like.');
    }
  };

  const repost = async () => {
    const on = !reel.reposted;
    try {
      const res = await api<{
        data: { counts: ReelCounts; liked: boolean; reposted: boolean };
      }>(`/earn/reels/${reel.id}/repost`, { method: on ? 'POST' : 'DELETE' });
      setCounts(res.data);
      toast(on ? 'Reposted to your profile' : 'Repost removed');
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not repost.');
    }
  };

  const remove = async () => {
    try {
      await api(`/earn/reels/${reel.id}`, { method: 'DELETE' });
      toast('Reel deleted');
      onRemoved(reel.id);
    } catch (e) {
      toast(e instanceof ApiError ? e.message : 'Could not delete the reel.');
    }
  };

  const onTap = () => {
    const now = Date.now();
    if (now - lastTap.current < 300) {
      // Double tap: like with a heart burst.
      setHeart((h) => h + 1);
      if (!reel.liked) void like(true);
      lastTap.current = 0;
      return;
    }
    lastTap.current = now;
    window.setTimeout(() => {
      if (lastTap.current === now) setPaused((p) => !p);
    }, 300);
  };

  const who = reel.organization
    ? { name: reel.organization.name, href: `/companies/${reel.organization.slug}` }
    : { name: reel.author.name, href: `/people/${reel.author.id}` };

  return (
    <article
      aria-label={`Reel by ${who.name}`}
      className="relative h-full w-full snap-start snap-always overflow-hidden bg-black"
    >
      {failed ? (
        <div className="flex h-full items-center justify-center p-8 text-center text-sm text-white/80">
          This video could not be played. It may still be processing, or your browser cannot play
          this format.
        </div>
      ) : (
        <video
          ref={setVideo}
          src={reel.videoUrl}
          className="h-full w-full object-cover"
          playsInline
          loop
          muted={muted}
          preload={active ? 'auto' : 'metadata'}
          onError={() => setFailed(true)}
          onClick={onTap}
          aria-label={reel.caption ?? 'Reel video'}
        />
      )}

      {heart ? (
        <span
          key={heart}
          aria-hidden
          className="animate-nf-heart pointer-events-none absolute inset-0 m-auto flex size-32 items-center justify-center text-8xl drop-shadow-lg"
        >
          <Icon name="heart" className="fill-current text-red-500" />
        </span>
      ) : null}
      {paused ? (
        <span
          aria-hidden
          className="pointer-events-none absolute inset-0 m-auto flex size-20 items-center justify-center rounded-full bg-black/40 text-4xl text-white"
        >
          <Icon name="play" className="fill-current" />
        </span>
      ) : null}

      <div className="pointer-events-none absolute inset-x-0 top-0 h-28 bg-gradient-to-b from-black/50 to-transparent" />
      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-64 bg-gradient-to-t from-black/80 via-black/30 to-transparent" />

      <button
        type="button"
        onClick={() => onMutedChange(!muted)}
        aria-label={muted ? 'Turn sound on' : 'Mute'}
        className="absolute top-3 right-3 rounded-full bg-black/40 px-3 py-1.5 text-sm text-white hover:bg-black/60"
      >
        <Icon name={muted ? 'volume-off' : 'volume'} />
      </button>

      {reel.sponsored ? (
        <div className="absolute top-3 left-3 flex items-center gap-2">
          <span className="rounded-full bg-white/90 px-2.5 py-1 text-xs font-semibold text-black">
            Sponsored
          </span>
          {earned ? (
            <span className="rounded-full bg-emerald-500 px-2.5 py-1 text-xs font-semibold text-white">
              ✓ Earned {reel.sponsored.rewardPoints} pts
            </span>
          ) : earnable ? (
            <span
              role="status"
              className="relative overflow-hidden rounded-full bg-amber-400 px-2.5 py-1 text-xs font-semibold text-black"
            >
              <span
                aria-hidden
                className="absolute inset-y-0 left-0 bg-amber-200 transition-[width] duration-200"
                style={{ width: `${Math.round(progress * 100)}%` }}
              />
              <span className="relative">
                {progress >= 1 ? 'Collecting…' : `Watch to earn ${reel.sponsored.rewardPoints} pts`}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      <div className="absolute right-3 bottom-24 flex flex-col items-center gap-4">
        <RailButton
          label={reel.liked ? 'Unlike' : 'Like'}
          icon="heart"
          count={reel.counts.likes}
          pressed={reel.liked}
          onClick={() => void like()}
        />
        <RailButton
          label="Comments"
          icon="message-circle"
          count={reel.counts.comments}
          onClick={() => setSheet('comments')}
        />
        {reel.mine ? null : (
          <RailButton
            label={reel.reposted ? 'Undo repost' : 'Repost'}
            icon="repeat"
            count={reel.counts.reposts}
            pressed={reel.reposted}
            onClick={() => void repost()}
          />
        )}
        <RailButton
          label="Share"
          icon="share"
          count={reel.counts.shares}
          onClick={() => setSheet('share')}
        />
        <RailButton label="More" icon="ellipsis" onClick={() => setSheet('more')} />
      </div>

      <div className="absolute inset-x-0 bottom-0 space-y-2 p-4 pr-20 text-white">
        <Link
          href={who.href as Route}
          className="flex w-fit items-center gap-2 font-semibold drop-shadow hover:underline"
        >
          <Avatar
            id={reel.author.id}
            name={who.name}
            photoId={reel.organization ? null : reel.author.avatarId}
            className="size-9 text-sm ring-2 ring-white/70"
          />
          {who.name}
        </Link>
        {reel.caption ? (
          <button
            type="button"
            onClick={() => setExpanded((x) => !x)}
            className={cn(
              'block text-left text-sm whitespace-pre-line drop-shadow',
              !expanded && 'line-clamp-2',
            )}
          >
            {reel.caption}
          </button>
        ) : null}
        {reel.sponsored?.linkUrl ? (
          <a
            href={reel.sponsored.linkUrl}
            target="_blank"
            rel="noopener noreferrer sponsored"
            className="inline-flex items-center gap-1 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black hover:bg-white/90"
          >
            {reel.sponsored.linkLabel ?? 'Learn more'} ↗
          </a>
        ) : null}
        <p className="text-xs text-white/70">{compactCount(reel.counts.views)} views</p>
      </div>

      {sheet === 'comments' ? (
        <CommentsSheet
          reelId={reel.id}
          onClose={() => setSheet(null)}
          onCount={(n) =>
            setReel((r) => ({ ...r, counts: { ...r.counts, comments: Math.max(0, n) } }))
          }
          count={reel.counts.comments}
        />
      ) : null}
      {sheet === 'share' ? (
        <ShareSheet
          reel={reel}
          onClose={() => setSheet(null)}
          onShared={(n) => {
            setReel((r) => ({ ...r, counts: { ...r.counts, shares: r.counts.shares + n } }));
            toast(n === 1 ? 'Sent to 1 person' : `Sent to ${n} people`);
          }}
          toast={toast}
        />
      ) : null}
      {sheet === 'report' ? (
        <ReportSheet
          reelId={reel.id}
          onClose={() => setSheet(null)}
          onDone={() => {
            toast('Thanks. Our team will review this reel.');
            onRemoved(reel.id);
          }}
        />
      ) : null}
      {sheet === 'more' ? (
        <MoreSheet
          reel={reel}
          onClose={() => setSheet(null)}
          onReport={() => setSheet('report')}
          onDelete={() => {
            setSheet(null);
            void remove();
          }}
          toast={toast}
        />
      ) : null}
    </article>
  );
}

function MoreSheet({
  reel,
  onClose,
  onReport,
  onDelete,
  toast,
}: {
  reel: Reel;
  onClose: () => void;
  onReport: () => void;
  onDelete: () => void;
  toast: Toast;
}) {
  const [confirm, setConfirm] = useState(false);
  const copy = async () => {
    const ok = await copyText(`${window.location.origin}/earn/r/${reel.id}`);
    toast(ok ? 'Link copied' : 'Could not copy the link');
    onClose();
  };
  const item =
    'flex w-full items-center gap-3 px-5 py-3.5 text-left text-sm font-medium hover:bg-muted';
  return (
    <Sheet title="More options" onClose={onClose}>
      <div className="pb-4">
        <button type="button" className={item} onClick={() => void copy()}>
          <Icon name="link" /> Copy link
        </button>
        {reel.mine ? (
          confirm ? (
            <button type="button" className={cn(item, 'text-danger')} onClick={onDelete}>
              <Icon name="trash" /> Yes, delete this reel
            </button>
          ) : (
            <button
              type="button"
              className={cn(item, 'text-danger')}
              onClick={() => setConfirm(true)}
            >
              <Icon name="trash" /> Delete reel
            </button>
          )
        ) : (
          <button type="button" className={cn(item, 'text-danger')} onClick={onReport}>
            <Icon name="flag" /> Report
          </button>
        )}
      </div>
    </Sheet>
  );
}
