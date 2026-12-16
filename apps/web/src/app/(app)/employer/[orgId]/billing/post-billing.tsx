'use client';

import { PRODUCT_KIND_HINTS } from '@nearfeeds/constants';
import { Alert, Badge, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useApi } from '../../../../../lib/use-api';
import { type BillingConfig, checkoutHref } from './billing-types';

/** Shown on a job or listing that waits for payment before it goes to review or live. */
export function PayToPublish({
  orgId,
  kind,
  targetId,
}: {
  orgId: string;
  kind: 'job_post' | 'listing_post';
  targetId: string;
}) {
  return (
    <Alert tone="warning">
      <p className="font-medium">Pay to publish</p>
      <p className="mt-1">
        Posting {kind === 'job_post' ? 'jobs' : 'listings'} on NearFeeds is a paid service now.
        Choose a package; once paid, this {kind === 'job_post' ? 'job' : 'listing'} goes live (or to
        review) straight away. Credits you already bought are used automatically.
      </p>
      <Link
        href={checkoutHref(orgId, { kind, target: targetId }) as Route}
        className={`${buttonVariants({ size: 'sm' })} mt-3`}
      >
        Choose a package and pay
      </Link>
    </Alert>
  );
}

/** Lets a live job or listing buy a Premium or Featured boost, when boosts are on. */
export function BoostOffer({
  orgId,
  kind,
  targetId,
  promotionTier,
  promotedUntil,
}: {
  orgId: string;
  kind: 'premium_job' | 'featured_listing';
  targetId: string;
  promotionTier?: string | null | undefined;
  promotedUntil?: string | null | undefined;
}) {
  const config = useApi<BillingConfig>('/billing/config');
  const active = promotedUntil && new Date(promotedUntil) > new Date();
  if (!active && !(config.data?.paymentsOpen && config.data.premiumEnabled)) return null;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-accent/40 bg-accent/5 p-4 text-sm">
      <div>
        {active ? (
          <p className="font-medium">
            <Badge tone="info">{promotionTier === 'premium' ? 'Premium' : 'Featured'}</Badge> until{' '}
            {new Date(promotedUntil!).toLocaleDateString('en-GB')}
          </p>
        ) : (
          <p className="font-medium">
            {kind === 'premium_job' ? 'Make it Premium' : 'Feature this listing'}
          </p>
        )}
        <p className="text-muted-foreground">{PRODUCT_KIND_HINTS[kind]}</p>
      </div>
      {config.data?.paymentsOpen && config.data.premiumEnabled ? (
        <Link
          href={checkoutHref(orgId, { kind, target: targetId }) as Route}
          className={buttonVariants({ size: 'sm', variant: 'accent' })}
        >
          {active ? 'Extend boost' : 'Boost'}
        </Link>
      ) : null}
    </div>
  );
}

/** Shown when the API answers 402: this step needs a paid package first. */
export function PaymentRequired({
  orgId,
  kind,
  message,
}: {
  orgId: string;
  kind: 'org_verification' | 'sponsored_ad' | 'job_post' | 'listing_post';
  message: string;
}) {
  return (
    <Alert tone="warning">
      <p>{message}</p>
      <Link
        href={checkoutHref(orgId, { kind }) as Route}
        className={`${buttonVariants({ size: 'sm' })} mt-3`}
      >
        Choose a package and pay
      </Link>
    </Alert>
  );
}
