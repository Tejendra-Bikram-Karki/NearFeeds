import { SECTOR_EMOJI } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { formatFieldValue } from '../lib/field-format';
import { formatDistance, formatPrice, listingImageUrl, type ListingCard } from '../lib/types';

const SECTOR_ICON: Record<string, string> = {
  shops: 'store',
  restaurants: 'utensils',
  stays: 'bed',
  offers: 'tag',
  tours: 'map',
};

function endsLabel(endsAt: string | null): string | null {
  if (!endsAt) return null;
  const days = Math.ceil((new Date(endsAt).getTime() - Date.now()) / 86_400_000);
  if (days <= 0) return 'Ends today';
  if (days === 1) return 'Ends tomorrow';
  return days <= 14
    ? `Ends in ${days} days`
    : `Until ${new Date(endsAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })}`;
}

/** One place, offer or tour in a grid: photo, name, business, area, price. */
export function ListingCardView({ listing }: { listing: ListingCard }) {
  const price = formatPrice(
    listing.priceMin,
    listing.priceMax,
    listing.priceUnit,
    listing.currency,
  );
  const distance = formatDistance(listing.distanceKm);
  const ends = listing.kind === 'offer' ? endsLabel(listing.endsAt) : null;
  return (
    <article className="group relative flex flex-col overflow-hidden rounded-2xl border border-border bg-surface transition hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-lg hover:shadow-primary/5">
      <div className="relative aspect-[4/3] overflow-hidden bg-gradient-to-br from-primary-soft to-primary/10">
        {listing.imageId ? (
          // Signed storage URLs behind a redirect; next/image can't optimise them.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={listingImageUrl(listing.imageId)}
            alt=""
            loading="lazy"
            className="size-full object-cover transition duration-500 group-hover:scale-105"
          />
        ) : (
          <span aria-hidden className="flex size-full items-center justify-center text-5xl">
            {SECTOR_EMOJI[SECTOR_ICON[listing.sector.slug] ?? ''] ?? '📍'}
          </span>
        )}
        {listing.boost ? (
          <span className="absolute top-3 right-3 rounded-full bg-accent px-2.5 py-1 text-xs font-bold text-accent-foreground shadow">
            Featured
          </span>
        ) : null}
        {listing.discountPercent ? (
          <span className="absolute top-3 left-3 rounded-full bg-danger px-2.5 py-1 text-xs font-bold text-white shadow">
            {listing.discountPercent}% off
          </span>
        ) : null}
        {listing.category ? (
          <span className="absolute right-3 bottom-3 rounded-full bg-background/90 px-2.5 py-1 text-xs font-medium backdrop-blur">
            {listing.category.name}
          </span>
        ) : null}
      </div>
      <div className="flex flex-1 flex-col gap-1 p-4">
        <h3 className="font-semibold leading-snug group-hover:text-primary">
          <Link
            href={`/explore/${listing.sector.slug}/${listing.id}` as Route}
            className="after:absolute after:inset-0"
          >
            {listing.title}
          </Link>
        </h3>
        <p className="text-sm">
          {listing.organization.slug === 'nearfeeds-directory' ? (
            <span className="text-muted-foreground">From OpenStreetMap</span>
          ) : (
            listing.organization.name
          )}
          {listing.organization.verification === 'verified' ? (
            <span className="ml-1.5 text-xs font-medium text-success">Verified</span>
          ) : null}
        </p>
        <p className="flex flex-wrap gap-x-1.5 text-sm text-muted-foreground">
          {listing.area ? <span>{listing.area}</span> : null}
          {distance ? <span>· {distance}</span> : null}
          {listing.durationDays ? (
            <span>
              · {listing.durationDays} {listing.durationDays === 1 ? 'day' : 'days'}
            </span>
          ) : null}
        </p>
        {listing.highlights?.length ? (
          <ul className="mt-1 flex flex-wrap gap-1.5">
            {listing.highlights.map((h) => (
              <li
                key={h.key}
                className="rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground"
              >
                {h.type === 'yes_no'
                  ? h.value
                    ? h.label
                    : `No ${h.label.toLowerCase()}`
                  : `${h.label}: ${formatFieldValue(h.type, h.value)}`}
              </li>
            ))}
          </ul>
        ) : null}
        <div className="mt-auto flex flex-wrap items-center justify-between gap-2 pt-2 text-sm">
          {price ? <span className="font-semibold">{price}</span> : <span />}
          {ends ? <span className="text-xs font-medium text-danger">{ends}</span> : null}
        </div>
      </div>
    </article>
  );
}
