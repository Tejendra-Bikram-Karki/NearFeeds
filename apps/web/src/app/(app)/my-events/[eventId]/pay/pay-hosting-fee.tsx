'use client';

import type { BillingConfig } from '@/app/(app)/employer/[orgId]/billing/billing-types';
import { OrderTotals, PayOrder } from '@/components/pay-order';
import { ApiError, api } from '@/lib/api-client';
import type { ManagedEvent, PersonalOrder } from '@/lib/events';
import { useApi } from '@/lib/use-api';
import { useLocalCurrency } from '@/lib/currency';
import { Alert, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';

/** Pays an event's hosting fee with a Nepali gateway, a card, PayPal or a bank transfer. */
export function PayHostingFee({ id }: { id: string }) {
  const event = useApi<ManagedEvent>(`/events/${id}/manage`);
  const config = useApi<BillingConfig>('/billing/config');
  const [order, setOrder] = useState<PersonalOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const local = useLocalCurrency();
  const key = useRef(crypto.randomUUID());
  const needsOrder = event.data?.status === 'awaiting_payment' && event.data.hostingFee.required;

  // Waits for the visitor's currency so the fee is priced in it.
  const ready = local.loaded;
  useEffect(() => {
    if (!needsOrder || order || !ready) return;
    api<{ data: PersonalOrder }>(`/events/${id}/checkout`, {
      body: {
        idempotencyKey: key.current,
        ...(local.currency ? { currency: local.currency } : {}),
      },
    }).then(
      (res) => setOrder(res.data),
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not start the payment.'),
    );
  }, [id, needsOrder, order, ready, local.currency]);

  if (event.error) return <Alert tone="danger">{event.error.message}</Alert>;
  if (!event.data || !config.data)
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  const back = (
    <Link
      href={`/my-events/${id}` as Route}
      className="text-sm text-muted-foreground hover:text-primary"
    >
      ← Back to the event
    </Link>
  );
  if (!needsOrder) {
    return (
      <div className="space-y-4">
        {back}
        <Alert>This event does not need a payment right now.</Alert>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {back}
      <Card title="Event hosting fee" description={event.data.title}>
        {order ? (
          <>
            <OrderTotals
              order={order}
              taxLabel={config.data.taxLabel}
              taxPercent={config.data.taxPercent}
            />
            <p className="pt-1 text-xs text-muted-foreground">Order {order.number}</p>
          </>
        ) : (
          <p className="text-sm text-muted-foreground">Preparing your order...</p>
        )}
      </Card>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {order ? (
        <PayOrder
          order={order}
          config={config.data}
          payPath={`/me/billing/orders/${order.id}/pay`}
          returnBase={`/my-events/orders/${order.id}`}
          allowWallet={false}
          onOrder={(o) => setOrder(o as PersonalOrder)}
        />
      ) : null}
    </div>
  );
}
