import { Icon, type IconName } from '@/components/icon';
import { JobMapStatic } from '@/components/map/job-map-static';
import { missingOrOffline } from '@/components/missing-or-offline';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { type EventDetail, countdown, eventWhen, feeLabel } from '@/lib/events';
import { serverData } from '@/lib/server-api';
import { jsonLdString, summary } from '@/lib/seo';
import { EVENT_TYPE_ICON, EVENT_TYPE_LABELS } from '@nearfeeds/constants';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { EventActions } from './event-actions';

type Props = { params: Promise<{ eventId: string }> };

const load = (id: string) =>
  /^[0-9a-f-]{36}$/i.test(id)
    ? serverData<EventDetail>(`/events/${encodeURIComponent(id)}`, { revalidate: 30 })
    : Promise.resolve(null);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const e = await load((await params).eventId);
  if (!e) return { title: 'Event not found', robots: { index: false } };
  const title = `${e.title}, ${e.venueName}, ${e.areaLabel}`;
  const description = `${eventWhen(e)}. ${summary(e.description)}`;
  const url = `/events/${e.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title,
      description,
      ...(e.posterUrl ? { images: [e.posterUrl] } : {}),
    },
    twitter: { card: 'summary_large_image', title, description },
  };
}

function Row({ icon, label, children }: { icon: IconName; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="mt-0.5 text-lg">
        <Icon name={icon} />
      </span>
      <div className="min-w-0">
        <dt className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
          {label}
        </dt>
        <dd className="text-sm">{children}</dd>
      </div>
    </div>
  );
}

export default async function EventPage({ params }: Props) {
  const e = await load((await params).eventId);
  if (!e) return missingOrOffline();
  const status = e.status === 'cancelled' ? 'cancelled' : e.ended ? 'ended' : countdown(e);
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: e.title,
    description: summary(e.description),
    startDate: e.startsAt,
    endDate: e.endsAt,
    eventStatus:
      e.status === 'cancelled'
        ? 'https://schema.org/EventCancelled'
        : 'https://schema.org/EventScheduled',
    eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
    location: {
      '@type': 'Place',
      name: e.venueName,
      address: [e.addressLine, e.areaLabel].filter(Boolean).join(', '),
      geo: { '@type': 'GeoCoordinates', latitude: e.pin.lat, longitude: e.pin.lng },
    },
    organizer: { '@type': e.host.organizationSlug ? 'Organization' : 'Person', name: e.host.name },
    offers: {
      '@type': 'Offer',
      price: e.entryFeeMinor / 100,
      priceCurrency: e.currency,
      availability: e.full ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock',
    },
  };

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="explore" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <article className="min-w-0 space-y-6">
          <Link
            href={'/events' as Route}
            className="text-sm text-muted-foreground hover:text-primary"
          >
            ← Events near you
          </Link>
          {e.status === 'cancelled' ? (
            <div
              role="status"
              className="rounded-2xl border border-danger/30 bg-danger-soft p-4 text-sm text-danger"
            >
              <strong>This event is cancelled.</strong> {e.statusReason}
            </div>
          ) : null}
          <header className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm">
            <div className="relative aspect-[16/9] bg-primary">
              {e.posterUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={e.posterUrl}
                  alt={`Poster for ${e.title}`}
                  className="size-full object-cover"
                />
              ) : (
                <span aria-hidden className="flex size-full items-center justify-center text-8xl">
                  <Icon name={EVENT_TYPE_ICON[e.type]} />
                </span>
              )}
              <span className="absolute top-4 left-4 rounded-full bg-background px-3 py-1 text-sm font-medium">
                <Icon name={EVENT_TYPE_ICON[e.type]} /> {EVENT_TYPE_LABELS[e.type]}
              </span>
              <span className="absolute top-4 right-4 rounded-full bg-accent px-3 py-1 text-sm font-bold text-accent-foreground shadow">
                {status === 'cancelled' ? 'Cancelled' : status === 'ended' ? 'Ended' : status}
              </span>
            </div>
            <div className="space-y-2 p-6">
              <p className="text-sm font-medium text-primary">{eventWhen(e)}</p>
              <h1 className="text-2xl font-bold tracking-tight text-balance sm:text-3xl">
                {e.title}
              </h1>
              <p className="text-sm text-muted-foreground">
                Hosted by{' '}
                {e.host.organizationSlug ? (
                  <Link
                    href={`/companies/${e.host.organizationSlug}` as Route}
                    className="font-medium text-foreground hover:text-primary"
                  >
                    {e.host.name}
                  </Link>
                ) : (
                  <span className="font-medium text-foreground">{e.host.name}</span>
                )}
                {e.host.verified ? (
                  <span className="ml-2 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                    ✓ Verified organizer
                  </span>
                ) : null}
              </p>
            </div>
          </header>

          <section aria-labelledby="about" className="nf-card space-y-3 p-6">
            <h2 id="about" className="text-lg font-semibold">
              About this event
            </h2>
            <p className="text-sm leading-relaxed whitespace-pre-line">{e.description}</p>
            {e.audience ? (
              <div className="rounded-xl bg-primary/5 p-4 text-sm">
                <p className="font-medium">Who should come</p>
                <p className="mt-1 whitespace-pre-line text-muted-foreground">{e.audience}</p>
              </div>
            ) : null}
          </section>

          {e.facilities.length ? (
            <section aria-labelledby="facilities" className="nf-card space-y-3 p-6">
              <h2 id="facilities" className="text-lg font-semibold">
                Facilities
              </h2>
              <ul className="flex flex-wrap gap-2">
                {e.facilities.map((f) => (
                  <li
                    key={f}
                    className="rounded-full bg-success-soft px-3 py-1 text-sm text-success"
                  >
                    ✓ {f}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {e.rules ? (
            <section aria-labelledby="rules" className="nf-card space-y-3 p-6">
              <h2 id="rules" className="text-lg font-semibold">
                Rules for participants
              </h2>
              <p className="text-sm leading-relaxed whitespace-pre-line">{e.rules}</p>
            </section>
          ) : null}

          {e.team.length ? (
            <section aria-labelledby="team" className="nf-card space-y-3 p-6">
              <h2 id="team" className="text-lg font-semibold">
                Organizing team
              </h2>
              <ul className="grid gap-3 sm:grid-cols-2">
                {e.team.map((t) => (
                  <li key={`${t.name}-${t.role}`} className="flex items-center gap-3">
                    <span
                      aria-hidden
                      className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-bold text-white"
                    >
                      {t.name
                        .split(/\s+/)
                        .slice(0, 2)
                        .map((w) => w[0])
                        .join('')
                        .toUpperCase()}
                    </span>
                    <span>
                      <span className="block text-sm font-medium">{t.name}</span>
                      {t.role ? (
                        <span className="block text-xs text-muted-foreground">{t.role}</span>
                      ) : null}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </article>

        <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
          <EventActions initial={e} />
          <dl className="nf-card space-y-4 p-5">
            <Row icon="calendar" label="When">
              {eventWhen(e)}
            </Row>
            <Row icon="map-pin" label="Where">
              <span className="font-medium">{e.venueName}</span>
              <br />
              {[e.addressLine, e.areaLabel].filter(Boolean).join(', ')}
              <br />
              <a
                href={`https://www.google.com/maps/dir/?api=1&destination=${e.pin.lat},${e.pin.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                className="text-primary hover:underline"
              >
                Get directions
              </a>
            </Row>
            <Row icon="ticket" label="Entry">
              {feeLabel(e)}
              {e.feeNote ? <span className="block text-muted-foreground">{e.feeNote}</span> : null}
            </Row>
            {e.capacity ? (
              <Row icon="users" label="Places">
                {Math.max(0, e.capacity - e.goingCount)} of {e.capacity} left
              </Row>
            ) : null}
            {e.contactPhone || e.contactEmail ? (
              <Row icon="phone" label="Contact the organizer">
                {e.contactPhone ? (
                  <a href={`tel:${e.contactPhone}`} className="block text-primary hover:underline">
                    {e.contactPhone}
                  </a>
                ) : null}
                {e.contactEmail ? (
                  <a
                    href={`mailto:${e.contactEmail}`}
                    className="block text-primary hover:underline"
                  >
                    {e.contactEmail}
                  </a>
                ) : null}
              </Row>
            ) : null}
          </dl>
          <div className="overflow-hidden rounded-2xl border border-border">
            <JobMapStatic point={e.pin} title={e.venueName} />
          </div>
        </aside>
      </main>
      <SiteFooter />
    </div>
  );
}
