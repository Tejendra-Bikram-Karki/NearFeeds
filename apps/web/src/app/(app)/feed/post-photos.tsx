'use client';

import { Icon } from '@/components/icon';
import { cn } from '@nearfeeds/ui';
import { useCallback, useEffect, useState } from 'react';
import { mediaUrl } from '@/components/avatar';

/** A post's photos in a LinkedIn-style grid; tapping one opens it full screen. */
export function PostPhotos({ ids, label }: { ids: string[]; label: string }) {
  const [open, setOpen] = useState<number | null>(null);
  if (!ids.length) return null;
  const n = ids.length;
  return (
    <>
      <div
        className={cn(
          'grid gap-1 overflow-hidden rounded-xl bg-muted',
          n === 1 ? 'grid-cols-1' : 'grid-cols-2',
          n === 3 && 'grid-rows-2',
        )}
      >
        {ids.map((id, i) => (
          <button
            key={id}
            type="button"
            aria-label={`Open photo ${i + 1} of ${n}`}
            onClick={() => setOpen(i)}
            className={cn(
              'relative block overflow-hidden focus-visible:outline-2 focus-visible:outline-primary',
              n === 1 ? 'max-h-[32rem]' : 'aspect-square',
              n === 3 && i === 0 && 'row-span-2 aspect-auto',
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URLs */}
            <img
              src={mediaUrl(id)}
              alt=""
              loading="lazy"
              decoding="async"
              className={cn(
                'size-full object-cover transition-transform duration-300',
                n === 1 && 'max-h-[32rem] object-contain',
              )}
            />
          </button>
        ))}
      </div>
      {open !== null ? <Lightbox ids={ids} index={open} label={label} onIndex={setOpen} /> : null}
    </>
  );
}

function Lightbox({
  ids,
  index,
  label,
  onIndex,
}: {
  ids: string[];
  index: number;
  label: string;
  onIndex: (i: number | null) => void;
}) {
  const go = useCallback(
    (step: number) => onIndex((index + step + ids.length) % ids.length),
    [ids.length, index, onIndex],
  );
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onIndex(null);
      if (e.key === 'ArrowRight') go(1);
      if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [go, onIndex]);

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`${label}: photo ${index + 1} of ${ids.length}`}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4"
      onClick={() => onIndex(null)}
    >
      {/* eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URLs */}
      <img
        src={mediaUrl(ids[index]!)}
        alt=""
        className="max-h-full max-w-full rounded-lg object-contain"
        onClick={(e) => e.stopPropagation()}
      />
      <button
        type="button"
        aria-label="Close"
        autoFocus
        onClick={() => onIndex(null)}
        className="absolute top-4 right-4 rounded-full bg-white/15 px-3 py-1.5 text-xl text-white hover:bg-white/25"
      >
        <Icon name="x" />
      </button>
      {ids.length > 1 ? (
        <>
          <button
            type="button"
            aria-label="Previous photo"
            onClick={(e) => {
              e.stopPropagation();
              go(-1);
            }}
            className="absolute left-3 rounded-full bg-white/15 px-3.5 py-2 text-2xl text-white hover:bg-white/25"
          >
            ‹
          </button>
          <button
            type="button"
            aria-label="Next photo"
            onClick={(e) => {
              e.stopPropagation();
              go(1);
            }}
            className="absolute right-3 rounded-full bg-white/15 px-3.5 py-2 text-2xl text-white hover:bg-white/25"
          >
            ›
          </button>
          <p className="absolute bottom-4 text-sm text-white/80">
            {index + 1} / {ids.length}
          </p>
        </>
      ) : null}
    </div>
  );
}
