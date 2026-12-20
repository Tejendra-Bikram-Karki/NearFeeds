'use client';

import { ORDER_STATUS_LABELS, formatMinor } from '@nearfeeds/constants';
import { Alert, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { ApiError, api } from '../../../../../../../../../lib/api-client';
import { useOrg } from '../../../../../org-shell';
import type { OrgOrder } from '../../../../billing-types';

/**
 * Where eSewa, Khalti, connectIPS, Stripe and PayPal send the payer back. The server checks the
 * payment with the provider; what the address says is never trusted alone.
 */
export function PaymentReturn() {
  const { org } = useOrg();
  const { orderId, outcome } = useParams<{ orderId: string; outcome: string; method: string }>();
  const params = useSearchParams();
  const [order, setOrder] = useState<OrgOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tries, setTries] = useState(0);

  useEffect(() => {
    let stop = false;
    const body = {
      data: params.get('data') ?? undefined,
      pidx: params.get('pidx') ?? undefined,
      session_id: params.get('session_id') ?? undefined,
      token: params.get('token') ?? undefined,
      TXNID: params.get('TXNID') ?? undefined,
    };
    const path =
      outcome === 'cancelled'
        ? `/orgs/${org.id}/billing/orders/${orderId}`
        : `/orgs/${org.id}/billing/orders/${orderId}/confirm`;
    api<{ data: OrgOrder }>(path, outcome === 'cancelled' ? {} : { body })
      .then((res) => {
        if (stop) return;
        setOrder(res.data);
        // Providers can take a few seconds to settle; check again a few times.
        if (res.data.status === 'pending' && outcome !== 'cancelled' && tries < 4) {
          setTimeout(() => setTries((t) => t + 1), 3000);
        }
      })
      .catch((e: unknown) => {
        if (!stop) setError(e instanceof ApiError ? e.message : 'Could not check the payment.');
      });
    return () => {
      stop = true;
    };
  }, [org.id, orderId, outcome, params, tries]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!order) return <p className="text-sm text-muted-foreground">Checking your payment...</p>;

  const paid = order.status === 'paid';
  const target =
    order.targetType === 'listing' && order.targetId
      ? order.kind === 'listing_post' || order.kind === 'featured_listing'
        ? `/employer/${org.id}/listings/${order.targetId}`
        : `/employer/${org.id}/jobs/${order.targetId}`
      : null;

  return (
    <div className="mx-auto max-w-lg">
      <Card
        title={
          paid
            ? 'Payment received. Thank you!'
            : order.status === 'awaiting_verification'
              ? 'We are checking your payment'
              : order.status === 'pending'
                ? outcome === 'cancelled'
                  ? 'Payment cancelled'
                  : 'Waiting for the payment to arrive'
                : ORDER_STATUS_LABELS[order.status]
        }
        description={`${order.number} · ${order.title} · ${formatMinor(order.totalMinor, order.currency)}`}
      >
        <p className="text-sm text-muted-foreground">
          {paid
            ? 'What you bought is active now. A receipt is in Billing and wallet.'
            : order.status === 'awaiting_verification'
              ? 'NearFeeds confirms bank payments, usually within a working day. We will notify you.'
              : order.status === 'pending'
                ? 'Nothing was charged. You can try again or choose another way to pay.'
                : (order.failureReason ?? 'This order did not go through.')}
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          {target ? (
            <Link href={target as Route} className={buttonVariants()}>
              Back to your post
            </Link>
          ) : null}
          {order.status === 'pending' ? (
            <Link
              href={`/employer/${org.id}/billing/checkout?order=${order.id}` as Route}
              className={buttonVariants({ variant: target ? 'outline' : 'primary' })}
            >
              Try again
            </Link>
          ) : null}
          <Link
            href={`/employer/${org.id}/billing` as Route}
            className={buttonVariants({ variant: 'outline' })}
          >
            Billing and wallet
          </Link>
        </div>
      </Card>
    </div>
  );
}
