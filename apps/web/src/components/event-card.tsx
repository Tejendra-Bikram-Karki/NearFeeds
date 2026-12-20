import { EVENT_TYPE_EMOJI, EVENT_TYPE_LABELS } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { type EventCard, countdown, dateTile, eventWhen, feeLabel } from '../lib/events';
import { formatDistance } from '../lib/types';

/** One event in a grid: poster, date tile, type, topic, place, fee and who is coming. */
export function EventCardView({ event, href }: { event: EventCard; href?: string }) {
  const tile = dateTile(event);
  const distance = formatDistance(event.distanceKm);
  const soon = countdown(event);
  return (
    <article className="group relative flex h-full flex-col overflow-hidden rounded-2xl border border-border bg-surface transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5">
      <div className="relative aspect-[16/10] overflow-hidden bg-gradient-to-br from-primary/80 via-[#9b6bff] to-accent/70">
        {event.posterUrl ? (
          // Signed storage URLs behind a redirect; next/image can't optimise them.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={event.posterUrl}
            alt=""
            loading="lazy"
            className="size-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <span aria-hidden className="flex size-full items-center justify-center text-6xl">
            {EVENT_TYPE_EMOJI[event.type]}
          </span>
        )}
        <span className="absolute top-3 left-3 flex flex-col items-center rounded-xl bg-background/95 px-2.5 py-1 leading-none shadow backdrop-blur">
          <span className="text-[10px] font-bold tracking-wider text-primary">{tile.month}</span>
          <span className="text-lg font-bold">{tile.day}</span>
        </span>
        <span className="absolute top-3 right-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium backdrop-blur">
          {EVENT_TYPE_EMOJI[event.type]} {EVENT_TYPE_LABELS[event.type]}
        </span>
        {soon === 'Happening now' || soon === 'Tomorrow' || soon.startsWith('Starts') ? (
          <span className="absolute bottom-3 left-3 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground shadow">
            {soon}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <p className="text-xs font-medium text-primary">{eventWhen(event)}</p>
        <h3 className="leading-snug font-semibold group-hover:text-primary">
          <Link
            href={(href ?? `/events/${event.id}`) as Route}
            className="after:absolute after:inset-0"
          >
            {event.title}
          </Link>
        </h3>
        <p className="text-sm text-muted-foreground">
          {event.venueName}, {event.areaLabel}
          {distance ? ` · ${distance}` : ''}
        </p>
        <p className="text-sm text-muted-foreground">By {event.host.name}</p>
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
          <span className="font-semibold">{feeLabel(event)}</span>
          <span className="text-xs text-muted-foreground">
            {event.goingCount} joining · {event.interestedCount} interested
          </span>
        </div>
      </div>
    </article>
  );
}
