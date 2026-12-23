'use client';

import { Icon } from '@/components/icon';
import { NEWEST_OLDEST, SortToggle } from '@/components/sort-toggle';
import { Alert, Button } from '@nearfeeds/ui';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { ReelCard } from './reel-card';
import type { Reel } from './types';

/** A short message that fades after a few seconds. */
export function useToast() {
  const [message, setMessage] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const toast = useCallback((m: string) => {
    setMessage(m);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setMessage(null), 3000);
  }, []);
  const node = message ? (
    <div
      role="status"
      aria-live="polite"
      className="animate-nf-fade-up pointer-events-none fixed inset-x-0 bottom-8 z-[60] mx-auto w-fit max-w-[90vw] rounded-full bg-foreground px-4 py-2 text-sm font-medium text-background shadow-lg"
    >
      {message}
    </div>
  ) : null;
  return { toast, node };
}

/**
 * The vertical reel player: one reel fills the frame, swipe or scroll to the
 * next, the reel in view plays, and more load as you near the end.
 */
export function ReelFeed({ initial, single }: { initial?: Reel[]; single?: boolean }) {
  const [reels, setReels] = useState<Reel[]>(initial ?? []);
  const [cursor, setCursor] = useState<string | null | undefined>(single ? null : undefined);
  const [loading, setLoading] = useState(!single);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState(0);
  const [muted, setMuted] = useState(true);
  const [order, setOrder] = useState<'newest' | 'oldest'>('newest');
  const frame = useRef<HTMLDivElement>(null);
  const { toast, node } = useToast();

  const loadMore = useCallback(
    async (after?: string, reset = false) => {
      setLoading(true);
      try {
        const p = new URLSearchParams();
        if (after) p.set('cursor', after);
        if (order !== 'newest') p.set('order', order);
        const res = await api<{ data: Reel[]; meta: { nextCursor: string | null } }>(
          `/earn/reels${p.size ? `?${p}` : ''}`,
        );
        if (reset) {
          setReels(res.data);
          setActive(0);
          frame.current?.scrollTo({ top: 0 });
        } else
          setReels((prev) => {
            const seen = new Set(prev.map((r) => r.id));
            return [...prev, ...res.data.filter((r) => !seen.has(r.id))];
          });
        setCursor(res.meta.nextCursor);
        setError(null);
      } catch (e) {
        setError(e instanceof ApiError ? e.message : 'Could not load reels.');
      } finally {
        setLoading(false);
      }
    },
    [order],
  );

  useEffect(() => {
    if (!single) queueMicrotask(() => void loadMore(undefined, true));
  }, [single, loadMore]);

  // Track which reel fills the frame.
  useEffect(() => {
    const root = frame.current;
    if (!root) return;
    const observer = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) setActive(Number((e.target as HTMLElement).dataset['index']));
        }
      },
      { root, threshold: 0.6 },
    );
    root.querySelectorAll('[data-index]').forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [reels.length]);

  // Load the next page when two reels from the end.
  useEffect(() => {
    if (cursor && !loading && active >= reels.length - 2) {
      queueMicrotask(() => void loadMore(cursor));
    }
  }, [active, cursor, loading, reels.length, loadMore]);

  // Arrow keys and J/K move between reels; M toggles sound.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target?.closest('input, textarea, [role="dialog"]')) return;
      const go = (d: number) => {
        const next = frame.current?.querySelector<HTMLElement>(`[data-index="${active + d}"]`);
        if (next) {
          e.preventDefault();
          next.scrollIntoView({ behavior: 'smooth' });
        }
      };
      if (e.key === 'ArrowDown' || e.key === 'j') go(1);
      if (e.key === 'ArrowUp' || e.key === 'k') go(-1);
      if (e.key === 'm') setMuted((m) => !m);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active]);

  const removed = useCallback(
    (id: string) => setReels((prev) => prev.filter((r) => r.id !== id)),
    [],
  );

  return (
    <div className="relative mx-auto w-full max-w-[440px]">
      {single ? null : (
        <div className="mb-3 flex justify-end">
          <SortToggle value={order} options={NEWEST_OLDEST} onChange={setOrder} label="Order" />
        </div>
      )}
      <div
        ref={frame}
        aria-label="Reels"
        className="h-[calc(100dvh-17rem)] min-h-[440px] sm:h-[calc(100dvh-12rem)] sm:min-h-[520px] snap-y snap-mandatory overflow-y-auto overscroll-contain rounded-2xl bg-black shadow-2xl [scrollbar-width:none]"
      >
        {reels.map((r, i) => (
          <div key={r.id} data-index={i} className="h-full">
            <ReelCard
              reel={r}
              active={i === active}
              muted={muted}
              onMutedChange={setMuted}
              onRemoved={removed}
              toast={toast}
            />
          </div>
        ))}
        {!loading && !error && reels.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-3 p-8 text-center text-white">
            <span aria-hidden className="text-5xl">
              <Icon name="play" />
            </span>
            <p className="text-lg font-semibold">No reels yet</p>
            <p className="text-sm text-white/70">Be the first to post one.</p>
          </div>
        ) : null}
        {loading && reels.length === 0 ? (
          <div className="flex h-full items-center justify-center text-sm text-white/70">
            Loading reels…
          </div>
        ) : null}
        {!cursor && reels.length > 0 && !single ? (
          <div className="flex h-40 snap-start items-center justify-center text-sm text-white/60">
            No more reels for now.
          </div>
        ) : null}
      </div>
      {error ? (
        <div className="mt-3 space-y-2">
          <Alert tone="danger">{error}</Alert>
          <Button variant="outline" size="sm" onClick={() => void loadMore(cursor ?? undefined)}>
            Try again
          </Button>
        </div>
      ) : null}
      {node}
    </div>
  );
}
