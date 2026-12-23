'use client';

import { POST_KIND_LABELS, type PostKind } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { formatPrice, listingImageUrl, type JobCard, type ListingCard } from '@/lib/types';

export interface PulseItem {
  id: string;
  kind: PostKind;
  area: string;
  at: string;
  reactions: number;
  comments: number;
}

const KIND_ICON: Record<PostKind, string> = {
  update: '📣',
  hiring: '💼',
  seeking: '🙋',
  question: '❓',
};

export function ago(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86_400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86_400)} d ago`;
}

export const money = (j: JobCard) =>
  j.salaryMin !== null
    ? `${j.currency} ${j.salaryMin.toLocaleString('en-IN')}${j.salaryMax ? `–${j.salaryMax.toLocaleString('en-IN')}` : '+'}`
    : null;

/**
 * The hero picture: a radar around "you", with floating cards for a job
 * nearby, a place nearby and what people are posting in the feed right now.
 */
export function LiveBoard({
  jobs,
  places,
  pulse,
}: {
  jobs: JobCard[];
  places: ListingCard[];
  pulse: PulseItem[];
}) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const t = window.setInterval(() => setI((v) => v + 1), 3200);
    return () => window.clearInterval(t);
  }, []);
  const job = jobs.length ? jobs[i % jobs.length]! : null;
  const job2 = jobs.length > 1 ? jobs[(i + 1) % jobs.length]! : null;
  const place = places.length ? places[i % places.length]! : null;
  const posts = pulse.length
    ? [0, 1, 2].map((k) => pulse[(i + k) % pulse.length]!).filter(Boolean)
    : [];

  return (
    <div className="relative mx-auto aspect-square w-full max-w-[30rem]">
      {/* Radar */}
      <div aria-hidden className="absolute inset-[8%] rounded-full border border-primary/15" />
      <div aria-hidden className="absolute inset-[22%] rounded-full border border-primary/15" />
      <div aria-hidden className="absolute inset-[36%] rounded-full border border-primary/20" />
      <div
        aria-hidden
        className="animate-nf-sweep absolute inset-[8%] rounded-full bg-[conic-gradient(from_0deg,transparent_0deg,transparent_290deg,rgb(167_139_250/0.45)_360deg)]"
      />
      <div
        aria-hidden
        className="animate-nf-ping absolute inset-[38%] rounded-full bg-primary/40"
      />
      <div
        aria-hidden
        className="absolute top-1/2 left-1/2 flex size-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-gradient-to-br from-primary to-[#a78bfa] text-xs font-bold text-white shadow-[0_0_40px_rgb(139_92_246/0.8)] ring-4 ring-primary/15"
      >
        You
      </div>
      {[
        { top: '20%', left: '30%' },
        { top: '64%', left: '70%' },
        { top: '72%', left: '34%' },
        { top: '36%', left: '78%' },
      ].map((s, k) => (
        <span
          aria-hidden
          key={k}
          style={s}
          className="absolute size-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-accent shadow-[0_0_12px_rgb(254_133_2/0.9)]"
        />
      ))}

      {/* Job nearby */}
      {job ? (
        <Link
          href={`/jobs/${job.id}` as Route}
          style={{ ['--nf-tilt' as string]: '-2deg' }}
          className="animate-nf-drift nf-glass-light absolute top-0 -left-2 w-60 rounded-2xl border-primary/10 p-3 text-foreground shadow-2xl shadow-primary/20 transition hover:scale-[1.03] sm:-left-6"
        >
          <p className="flex items-center justify-between text-[11px] font-semibold tracking-wide text-primary uppercase">
            <span>💼 Hiring nearby</span>
            {job.distanceKm !== null ? (
              <span className="text-muted-foreground normal-case">{job.distanceKm} km</span>
            ) : null}
          </p>
          <p key={job.id} className="mt-1 animate-nf-fade-up truncate font-semibold">
            {job.title}
          </p>
          <p className="truncate text-xs text-muted-foreground">
            {job.organization.name}
            {job.area ? ` · ${job.area}` : ''}
          </p>
          {money(job) ? (
            <p className="mt-2 inline-block rounded-full bg-success-soft px-2 py-0.5 text-[11px] font-medium text-success">
              {money(job)}
            </p>
          ) : null}
        </Link>
      ) : null}

      {/* Feed pulse */}
      {posts.length ? (
        <div
          style={{ animationDelay: '1.2s', ['--nf-tilt' as string]: '2deg' }}
          className="animate-nf-drift nf-hero absolute top-[30%] -right-2 w-64 rounded-2xl border border-white/20 p-3 text-white shadow-2xl shadow-primary/30 sm:-right-8"
        >
          <p className="flex items-center gap-2 text-[11px] font-semibold tracking-wide text-violet-200 uppercase">
            <span className="relative flex size-2">
              <span className="animate-nf-ping absolute inline-flex size-full rounded-full bg-emerald-400" />
              <span className="relative inline-flex size-2 rounded-full bg-emerald-400" />
            </span>
            Live in the feed
          </p>
          <ul className="mt-2 space-y-1.5">
            {posts.map((p, k) => (
              <li
                key={`${p.id}-${i}-${k}`}
                style={{ animationDelay: `${k * 0.08}s` }}
                className="flex animate-nf-fade-up items-center gap-2 rounded-lg bg-white/5 px-2 py-1.5 text-xs"
              >
                <span aria-hidden>{KIND_ICON[p.kind]}</span>
                <span className="min-w-0 flex-1 truncate">
                  {POST_KIND_LABELS[p.kind]} · {p.area}
                </span>
                <span className="shrink-0 text-white/55">{ago(p.at)}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : null}

      {/* Place nearby */}
      {place ? (
        <Link
          href={`/explore/${place.sector.slug}/${place.id}` as Route}
          style={{ animationDelay: '2.4s', ['--nf-tilt' as string]: '-1deg' }}
          className="animate-nf-drift nf-glass-light absolute bottom-2 left-2 flex w-64 items-center gap-3 rounded-2xl border-primary/10 p-2.5 text-foreground shadow-2xl shadow-primary/20 transition hover:scale-[1.03]"
        >
          <span className="relative size-14 shrink-0 overflow-hidden rounded-xl bg-primary-soft">
            {place.imageId ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={listingImageUrl(place.imageId)}
                alt=""
                className="size-full object-cover"
                loading="lazy"
              />
            ) : (
              <span aria-hidden className="flex size-full items-center justify-center text-2xl">
                📍
              </span>
            )}
          </span>
          <span className="min-w-0">
            <span className="block text-[11px] font-semibold tracking-wide text-accent-hover uppercase">
              📍 {place.sector.name} nearby
            </span>
            <span key={place.id} className="block animate-nf-fade-up truncate font-semibold">
              {place.title}
            </span>
            <span className="block truncate text-xs text-muted-foreground">
              {formatPrice(place.priceMin, place.priceMax, place.priceUnit, place.currency) ??
                place.area ??
                place.organization.name}
            </span>
          </span>
        </Link>
      ) : null}

      {/* A second job, smaller */}
      {job2 ? (
        <Link
          href={`/jobs/${job2.id}` as Route}
          style={{ animationDelay: '3.2s' }}
          className="animate-nf-drift nf-glass-light absolute -right-1 bottom-[6%] hidden w-48 rounded-xl border-primary/10 px-3 py-2 text-foreground shadow-xl shadow-primary/15 sm:block"
        >
          <p className="truncate text-sm font-semibold">{job2.title}</p>
          <p className="truncate text-[11px] text-muted-foreground">
            {job2.area ?? job2.organization.name}
          </p>
        </Link>
      ) : null}
    </div>
  );
}
