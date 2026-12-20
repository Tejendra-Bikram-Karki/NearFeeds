'use client';

import {
  type BillingConfig,
  type NextStep,
  submitForm,
} from '@/app/(app)/employer/[orgId]/billing/billing-types';
import { ApiError, api } from '@/lib/api-client';
import { uploadDocument } from '@/lib/upload';
import {
  INTERNATIONAL_METHODS,
  NATIONAL_METHODS,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  type OrderStatus,
  type PaymentMethod,
  type ProductKind,
  chargeCurrencyFor,
  formatMinor,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';

/** The parts of an order every checkout shows. */
export interface PayableOrder {
  id: string;
  number: string;
  kind: ProductKind;
  title: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  baseCurrency?: string | null;
  baseSubtotalMinor?: number | null;
  baseTaxMinor?: number | null;
  status: OrderStatus;
  expiresAt: string;
}

/** Totals, with the original price when it was converted into the payer's currency. */
export function OrderTotals({
  order,
  taxLabel,
  taxPercent,
}: {
  order: PayableOrder;
  taxLabel: string;
  taxPercent: number;
}) {
  const row = (label: string, minor: number, strong = false) => (
    <div
      className={
        strong
          ? 'flex justify-between border-t border-border pt-2 text-base font-semibold'
          : 'flex justify-between'
      }
    >
      <dt className={strong ? undefined : 'text-muted-foreground'}>{label}</dt>
      <dd>{formatMinor(minor, order.currency)}</dd>
    </div>
  );
  return (
    <dl className="space-y-1 text-sm">
      {row('Price', order.subtotalMinor)}
      {order.taxMinor ? row(`${taxLabel} (${taxPercent}%)`, order.taxMinor) : null}
      {row('Total', order.totalMinor, true)}
      {order.baseCurrency ? (
        <p className="pt-1 text-xs text-muted-foreground">
          Converted from{' '}
          {formatMinor(
            (order.baseSubtotalMinor ?? 0) + (order.baseTaxMinor ?? 0),
            order.baseCurrency,
          )}{' '}
          at today&apos;s exchange rate.
        </p>
      ) : null}
    </dl>
  );
}

/**
 * Picks a payment method and pays: Nepali wallets and banks, cards and PayPal
 * worldwide, the NearFeeds wallet, or a bank transfer with its receipt.
 */
export function PayOrder({
  order,
  config,
  payPath,
  returnBase,
  allowWallet,
  onOrder,
}: {
  order: PayableOrder;
  config: BillingConfig;
  /** POST endpoint that starts paying this order. */
  payPath: string;
  /** Where the browser goes after an instant payment: `${returnBase}/return/${method}`. */
  returnBase: string;
  allowWallet: boolean;
  onOrder: (order: PayableOrder) => void;
}) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [bank, setBank] = useState<Extract<NextStep, { type: 'bank_details' }> | null>(null);
  const [reference, setReference] = useState('');
  const [receipt, setReceipt] = useState<File | null>(null);

  const pay = async (method: PaymentMethod, extra: object = {}) => {
    setPending(true);
    setError(null);
    try {
      const res = await api<{ data: { order: PayableOrder; next: NextStep } }>(payPath, {
        body: { method, ...extra },
      });
      onOrder(res.data.order);
      const next = res.data.next;
      if (next.type === 'done') {
        router.push(`${returnBase}/return/${method}` as Route);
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
      setError(e instanceof Error ? e.message : 'Could not start the payment.');
      setPending(false);
    }
  };

  const sendTransfer = async () => {
    setPending(true);
    setError(null);
    try {
      const proof = receipt ? await uploadDocument(receipt, 'payment_proof') : null;
      await pay('bank_transfer', {
        payerReference: reference.trim(),
        ...(proof ? { proofDocumentId: proof.id } : {}),
      });
    } catch (e) {
      setError(e instanceof ApiError || e instanceof Error ? e.message : 'Could not send it.');
      setPending(false);
    }
  };

  if (order.status === 'awaiting_verification') {
    return <Alert>We are checking your payment, usually within a working day.</Alert>;
  }
  if (order.status !== 'pending') {
    return (
      <Alert tone="info">This order is {ORDER_STATUS_LABELS[order.status].toLowerCase()}.</Alert>
    );
  }

  if (bank) {
    return (
      <Card title="Pay by bank transfer or deposit">
        {error ? (
          <Alert tone="danger" className="mb-3">
            {error}
          </Alert>
        ) : null}
        <dl className="grid gap-1 text-sm sm:grid-cols-2">
          {Object.entries(bank.details).map(([k, v]) => (
            <div key={k}>
              <dt className="text-muted-foreground">
                {k.replace(/([A-Z])/g, ' $1').toLowerCase()}
              </dt>
              <dd className="font-medium break-all">{v}</dd>
            </div>
          ))}
        </dl>
        {bank.instructions ? (
          <p className="mt-3 text-sm whitespace-pre-line">{bank.instructions}</p>
        ) : null}
        <p className="mt-3 text-sm">
          Send <strong>{formatMinor(order.totalMinor, order.currency)}</strong> and write{' '}
          <strong>{order.number}</strong> in the remarks. Then enter the bank&apos;s reference
          {bank.receiptRequired ? ' and upload the receipt or deposit slip' : ''}. We confirm it,
          usually within a working day.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <Field id="ref" label="Transfer or voucher reference">
            <Input id="ref" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field
            id="receipt"
            label={bank.receiptRequired ? 'Receipt (photo or PDF)' : 'Receipt (optional)'}
            hint="JPG, PNG, WebP or PDF, up to 8 MB."
          >
            <Input
              id="receipt"
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              onChange={(e) => setReceipt(e.target.files?.[0] ?? null)}
            />
          </Field>
        </div>
        <Button
          className="mt-3"
          disabled={pending || reference.trim().length < 3 || (bank.receiptRequired && !receipt)}
          onClick={() => void sendTransfer()}
        >
          {pending ? 'Sending...' : 'I have paid'}
        </Button>
      </Card>
    );
  }

  const methods = config.methods.filter(
    (m) =>
      (allowWallet || m.method !== 'wallet') &&
      !(m.method === 'wallet' && order.kind === 'wallet_topup'),
  );
  const group = (title: string, list: typeof methods) =>
    list.length ? (
      <div key={title}>
        <p className="mb-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
          {title}
        </p>
        <ul className="space-y-2">
          {list.map((m) => {
            const charged = chargeCurrencyFor(m.method, order.currency);
            return (
              <li key={m.method}>
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void pay(m.method)}
                  className="flex w-full items-center justify-between gap-3 rounded-lg border border-border p-4 text-left hover:border-primary disabled:opacity-50"
                >
                  <span>
                    <span className="font-medium">{m.displayName}</span>
                    <span className="block text-sm text-muted-foreground">
                      {m.instructions ?? PAYMENT_METHOD_LABELS[m.method]}
                      {charged !== order.currency && m.method !== 'wallet'
                        ? ` Charged in ${charged}.`
                        : ''}
                    </span>
                  </span>
                  {m.mode === 'test' && !['wallet', 'bank_transfer'].includes(m.method) ? (
                    <Badge tone="warning">Test</Badge>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    ) : null;

  return (
    <Card title="Choose how to pay">
      {error ? (
        <Alert tone="danger" className="mb-3">
          {error}
        </Alert>
      ) : null}
      <div className="space-y-4">
        {(order.currency === 'NPR' ? ['Nepal', 'International'] : ['International', 'Nepal']).map(
          (g) =>
            group(
              g,
              methods.filter((m) =>
                (g === 'Nepal' ? NATIONAL_METHODS : INTERNATIONAL_METHODS).includes(m.method),
              ),
            ),
        )}
        {group(
          'Wallet and bank',
          methods.filter((m) => m.method === 'wallet' || m.method === 'bank_transfer'),
        )}
        {methods.length === 0 ? (
          <p className="text-sm text-muted-foreground">No payment method is available yet.</p>
        ) : null}
      </div>
      <p className="mt-3 text-xs text-muted-foreground">
        Payments are confirmed with the provider before anything is activated. The order closes{' '}
        {new Date(order.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}{' '}
        if unpaid.
      </p>
    </Card>
  );
}
