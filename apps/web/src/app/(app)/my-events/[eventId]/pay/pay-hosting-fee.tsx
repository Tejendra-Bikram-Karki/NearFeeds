'use client';

import {
  type BillingConfig,
  type NextStep,
  submitForm,
} from '@/app/(app)/employer/[orgId]/billing/billing-types';
import { ApiError, api } from '@/lib/api-client';
import type { ManagedEvent, PersonalOrder } from '@/lib/events';
import { useApi } from '@/lib/use-api';
import { PAYMENT_METHOD_LABELS, type PaymentMethod, formatMinor } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';

/** Pays an event's hosting fee with eSewa, Khalti, a card or a bank transfer. */
export function PayHostingFee({ id }: { id: string }) {
  const router = useRouter();
  const event = useApi<ManagedEvent>(`/events/${id}/manage`);
  const config = useApi<BillingConfig>('/billing/config');
  const [order, setOrder] = useState<PersonalOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [bank, setBank] = useState<Extract<NextStep, { type: 'bank_details' }> | null>(null);
  const [reference, setReference] = useState('');
  const key = useRef(crypto.randomUUID());
  const needsOrder = event.data?.status === 'awaiting_payment' && event.data.hostingFee.required;

  useEffect(() => {
    if (!needsOrder || order) return;
    api<{ data: PersonalOrder }>(`/events/${id}/checkout`, {
      body: { idempotencyKey: key.current },
    }).then(
      (res) => setOrder(res.data),
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not start the payment.'),
    );
  }, [id, needsOrder, order]);

  const pay = async (method: PaymentMethod, payerReference?: string) => {
    if (!order) return;
    setPending(true);
    setError(null);
    try {
      const res = await api<{ data: { order: PersonalOrder; next: NextStep } }>(
        `/me/billing/orders/${order.id}/pay`,
        { body: { method, payerReference } },
      );
      const next = res.data.next;
      setOrder(res.data.order);
      if (next.type === 'done') {
        router.push(`/my-events/orders/${order.id}/return/${method}` as Route);
      } else if (next.type === 'redirect') {
        if (!/^https:\/\//.test(next.url)) throw new Error('Unexpected payment address.');
        window.location.assign(next.url);
      } else if (next.type === 'form') {
        submitForm(next.url, next.fields);
      } else {
        setBank(next);
        setPending(false);
      }
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not start the payment.');
      setPending(false);
    }
  };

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
  const methods = config.data.methods.filter(
    (m) =>
      m.method !== 'wallet' && (!m.currencies || !order || m.currencies.includes(order.currency)),
  );

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      {back}
      <Card title="Event hosting fee" description={event.data.title}>
        {order ? (
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Hosting one event</dt>
              <dd>{formatMinor(order.subtotalMinor, order.currency)}</dd>
            </div>
            {order.taxMinor ? (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">{config.data.taxLabel}</dt>
                <dd>{formatMinor(order.taxMinor, order.currency)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatMinor(order.totalMinor, order.currency)}</dd>
            </div>
            <p className="pt-1 text-xs text-muted-foreground">Order {order.number}</p>
          </dl>
        ) : (
          <p className="text-sm text-muted-foreground">Preparing your order...</p>
        )}
      </Card>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {order && order.status === 'awaiting_verification' ? (
        <Alert>We are checking your bank payment, usually within a working day.</Alert>
      ) : order && bank ? (
        <Card title="Pay by bank transfer or deposit">
          <dl className="grid gap-1 text-sm sm:grid-cols-2">
            {Object.entries(bank.details)
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k}>
                  <dt className="text-muted-foreground">
                    {k.replace(/([A-Z])/g, ' $1').toLowerCase()}
                  </dt>
                  <dd className="font-medium">{v}</dd>
                </div>
              ))}
          </dl>
          {bank.instructions ? (
            <p className="mt-3 text-sm whitespace-pre-line">{bank.instructions}</p>
          ) : null}
          <p className="mt-3 text-sm">
            Write <strong>{order.number}</strong> in the remarks, then enter the bank&apos;s
            reference below.
          </p>
          <div className="mt-3 flex flex-wrap items-end gap-2">
            <Field id="ref" label="Transfer or voucher reference" className="flex-1">
              <Input id="ref" value={reference} onChange={(e) => setReference(e.target.value)} />
            </Field>
            <Button
              disabled={pending || reference.trim().length < 3}
              onClick={() => void pay('bank_transfer', reference.trim())}
            >
              I have paid
            </Button>
          </div>
        </Card>
      ) : order ? (
        <Card title="Choose how to pay">
          <ul className="space-y-2">
            {methods.map((m) => (
              <li key={m.method}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void pay(m.method)}
                  className="flex w-full items-center justify-between rounded-lg border border-border p-4 text-left hover:border-primary disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium">{m.displayName}</span>
                    <span className="block text-sm text-muted-foreground">
                      {m.instructions ?? PAYMENT_METHOD_LABELS[m.method]}
                    </span>
                  </span>
                  {m.mode === 'test' && m.method !== 'bank_transfer' ? (
                    <Badge tone="warning">Test</Badge>
                  ) : null}
                </button>
              </li>
            ))}
            {methods.length === 0 ? (
              <li className="text-sm text-muted-foreground">No payment method is available yet.</li>
            ) : null}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
