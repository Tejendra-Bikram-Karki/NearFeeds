'use client';

import { ApiError, api } from '@/lib/api-client';
import type { PersonalOrder } from '@/lib/events';
import { ORDER_STATUS_LABELS, formatMinor } from '@nearfeeds/constants';
import { Alert, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/** Where eSewa, Khalti, connectIPS, Stripe and PayPal send an organizer back. The server checks with the provider. */
export function EventPaymentReturn() {
  const { orderId, outcome } = useParams<{ orderId: string; outcome: string; method: string }>();
  const params = useSearchParams();
  const [order, setOrder] = useState<PersonalOrder | null>(null);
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
        ? `/me/billing/orders/${orderId}`
        : `/me/billing/orders/${orderId}/confirm`;
    api<{ data: PersonalOrder }>(path, outcome === 'cancelled' ? {} : { body })
      .then((res) => {
        if (stop) return;
        setOrder(res.data);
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
  }, [orderId, outcome, params, tries]);

  if (error) return <Alert tone="danger">{error}</Alert>;
  if (!order) return <p className="text-sm text-muted-foreground">Checking your payment...</p>;
  const paid = order.status === 'paid';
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
            ? 'Your event moves on now: straight live for verified organizers, otherwise to a quick review.'
            : order.status === 'awaiting_verification'
              ? 'NearFeeds confirms bank payments, usually within a working day. We will notify you.'
              : order.status === 'pending'
                ? 'Nothing was charged. You can try again.'
                : (order.failureReason ?? 'This payment did not go through.')}
        </p>
        {order.targetId ? (
          <Link
            href={`/my-events/${order.targetId}` as Route}
            className={`${buttonVariants()} mt-4`}
          >
            Back to your event
          </Link>
        ) : null}
      </Card>
    </div>
  );
}
