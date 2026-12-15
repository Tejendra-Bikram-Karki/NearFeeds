'use client';

import { BUSINESS_KIND_LABELS, ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { type BusinessListing, formatPrice, listingImageUrl } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { JobStatus } from '../jobs/job-status';
import { useOrg } from '../org-shell';

export function ListingsPanel() {
  const { org, can, readOnly } = useOrg();
  const listings = useApi<BusinessListing[]>(`/orgs/${org.id}/listings`);
  return (
    <div className="space-y-6">
      {org.verification !== 'verified' ? (
        <Alert>
          Listings from businesses without the Business Verified badge are checked by NearFeeds
          before they go live, usually within a working day.{' '}
          <Link href={`/employer/${org.id}/verification` as Route} className="underline">
            Get verified
          </Link>{' '}
          to publish straight away.
        </Alert>
      ) : null}
      <Card
        title="Places, offers and tours"
        description="What people nearby see when they explore shops, food, stays, deals and trips."
        actions={
          can(O.JOBS_WRITE) && !readOnly ? (
            <Link
              href={`/employer/${org.id}/listings/new` as Route}
              className={buttonVariants({ size: 'sm' })}
            >
              New listing
            </Link>
          ) : null
        }
      >
        {listings.error ? <Alert tone="danger">{listings.error.message}</Alert> : null}
        {listings.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Nothing listed yet. Add your shop, restaurant, rooms, a deal or a tour.
          </p>
        ) : null}
        <ul className="divide-y divide-border">
          {listings.data?.map((l) => {
            const price = formatPrice(l.priceMin, l.priceMax, l.priceUnit, l.currency);
            return (
              <li key={l.id} className="flex flex-wrap items-start gap-3 py-3">
                <span className="size-14 shrink-0 overflow-hidden rounded-lg bg-primary-soft">
                  {l.imageIds[0] ? (
                    // eslint-disable-next-line @next/next/no-img-element -- signed storage URLs
                    <img
                      src={listingImageUrl(l.imageIds[0])}
                      alt=""
                      className="size-full object-cover"
                    />
                  ) : null}
                </span>
                <div className="min-w-0 flex-1 text-sm">
                  <Link
                    href={`/employer/${org.id}/listings/${l.id}` as Route}
                    className="font-medium hover:underline"
                  >
                    {l.title}
                  </Link>
                  <p className="text-muted-foreground">
                    {l.sector.name} · {BUSINESS_KIND_LABELS[l.kind]}
                    {price ? ` · ${price}` : ''}
                    {l.expiresAt && l.displayStatus === 'published'
                      ? ` · up until ${new Date(l.expiresAt).toLocaleDateString('en-GB')}`
                      : ''}
                  </p>
                  {l.displayStatus === 'rejected' && l.moderationReason ? (
                    <p className="mt-1 text-danger">Not approved: {l.moderationReason}</p>
                  ) : null}
                </div>
                <JobStatus status={l.displayStatus} />
              </li>
            );
          })}
        </ul>
      </Card>
    </div>
  );
}
