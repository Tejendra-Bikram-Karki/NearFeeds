'use client';

import {
  BILLING_RULES,
  PAYMENT_METHOD_LABELS,
  PRODUCT_KIND_HINTS,
  PRODUCT_KIND_LABELS,
  formatMinor,
  toMinor,
  type PaymentMethod,
  type ProductKind,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { ApiError, api } from '../../../../../../lib/api-client';
import { useApi } from '../../../../../../lib/use-api';
import { useOrg } from '../../org-shell';
import {
  type BillingConfig,
  type NextStep,
  type OrgOrder,
  type Package,
  submitForm,
} from '../billing-types';

const TARGET_TYPE: Partial<Record<ProductKind, 'listing' | 'ad'>> = {
  job_post: 'listing',
  listing_post: 'listing',
  premium_job: 'listing',
  featured_listing: 'listing',
  sponsored_ad: 'ad',
};

/**
 * Buy a package (optionally for one job, listing or ad), or add money to the
 * wallet, then pay with the wallet, eSewa, Khalti, a card or a bank transfer.
 */
export function Checkout() {
  const { org } = useOrg();
  const params = useSearchParams();
  const router = useRouter();
  const kind = params.get('kind') as ProductKind | null;
  const target = params.get('target');
  const config = useApi<BillingConfig>('/billing/config');
  const packages = useApi<Package[]>('/billing/packages');
  const existing = useApi<OrgOrder>(
    params.get('order') ? `/orgs/${org.id}/billing/orders/${params.get('order')}` : null,
  );
  const [order, setOrder] = useState<OrgOrder | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [topup, setTopup] = useState('1000');
  const [bank, setBank] = useState<Extract<NextStep, { type: 'bank_details' }> | null>(null);
  const [reference, setReference] = useState('');
  // One key per visit: a double click or a retry returns the same order.
  const idempotencyKey = useRef<string | null>(null);
  const current = order ?? existing.data;

  const fail = (e: unknown, fallback: string) => {
    setError(e instanceof ApiError ? e.message : fallback);
    setPending(false);
  };

  const start = async (body: Record<string, unknown>) => {
    setPending(true);
    setError(null);
    idempotencyKey.current ??= crypto.randomUUID();
    try {
      const res = await api<{ data: OrgOrder }>(`/orgs/${org.id}/billing/checkout`, {
        body: {
          ...body,
          organizationId: org.id,
          idempotencyKey: `${idempotencyKey.current}:${JSON.stringify(body)}`.slice(0, 100),
        },
      });
      setOrder(res.data);
      setPending(false);
    } catch (e) {
      fail(e, 'Could not start the order.');
    }
  };

  const pay = async (method: PaymentMethod, payerReference?: string) => {
    if (!current) return;
    setPending(true);
    setError(null);
    try {
      const res = await api<{ data: { order: OrgOrder; next: NextStep } }>(
        `/orgs/${org.id}/billing/orders/${current.id}/pay`,
        { body: { method, payerReference } },
      );
      const next = res.data.next;
      if (next.type === 'done') {
        router.push(`/employer/${org.id}/billing/orders/${current.id}/return/${method}` as Route);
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
      fail(e, 'Could not start the payment.');
    }
  };

  if (config.error) return <Alert tone="danger">{config.error.message}</Alert>;
  if (!config.data || !packages.data)
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  const c = config.data;

  if (!c.paymentsOpen) {
    return (
      <Card title="Payments are not open yet">
        <p className="text-sm text-muted-foreground">
          NearFeeds is free right now. Publish your job or listing and it goes straight to review.
        </p>
      </Card>
    );
  }

  // Step 2: pay for the order.
  if (current) {
    const methods = c.methods.filter(
      (m) =>
        (!m.currencies || m.currencies.includes(current.currency)) &&
        !(m.method === 'wallet' && current.kind === 'wallet_topup'),
    );
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card title={`Order ${current.number}`} description={current.title}>
          <dl className="space-y-1 text-sm">
            <div className="flex justify-between">
              <dt className="text-muted-foreground">Price</dt>
              <dd>{formatMinor(current.subtotalMinor, current.currency)}</dd>
            </div>
            {current.taxMinor ? (
              <div className="flex justify-between">
                <dt className="text-muted-foreground">
                  {c.taxLabel} ({c.taxPercent}%)
                </dt>
                <dd>{formatMinor(current.taxMinor, current.currency)}</dd>
              </div>
            ) : null}
            <div className="flex justify-between border-t border-border pt-2 text-base font-semibold">
              <dt>Total</dt>
              <dd>{formatMinor(current.totalMinor, current.currency)}</dd>
            </div>
          </dl>
        </Card>
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {current.status !== 'pending' ? (
          <Alert tone="info">This order is {current.status.replace('_', ' ')}.</Alert>
        ) : bank ? (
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
              Write <strong>{current.number}</strong> in the transfer remarks. Then enter the
              bank&apos;s reference below and NearFeeds will confirm it, usually within a working
              day.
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
        ) : (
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
                    {m.mode === 'test' && m.method !== 'wallet' && m.method !== 'bank_transfer' ? (
                      <Badge tone="warning">Test</Badge>
                    ) : null}
                  </button>
                </li>
              ))}
              {methods.length === 0 ? (
                <li className="text-sm text-muted-foreground">
                  No payment method takes {current.currency} yet.
                </li>
              ) : null}
            </ul>
            <p className="mt-3 text-xs text-muted-foreground">
              Payments are confirmed with the provider before anything is activated. The order
              closes{' '}
              {new Date(current.expiresAt).toLocaleTimeString('en-GB', {
                hour: '2-digit',
                minute: '2-digit',
              })}{' '}
              if unpaid.
            </p>
          </Card>
        )}
      </div>
    );
  }

  // Step 1: choose what to buy.
  if (kind === 'wallet_topup') {
    return (
      <div className="mx-auto max-w-md space-y-4">
        <Card
          title="Add money to your wallet"
          description="Use it to pay for posts, boosts and ads instantly."
        >
          <Field
            id="amount"
            label="Amount (NPR)"
            hint={`From ${BILLING_RULES.minTopupMinor / 100} to ${(BILLING_RULES.maxTopupMinor / 100).toLocaleString()}.`}
          >
            <Input
              id="amount"
              type="number"
              min={BILLING_RULES.minTopupMinor / 100}
              value={topup}
              onChange={(e) => setTopup(e.target.value)}
            />
          </Field>
          {error ? (
            <Alert tone="danger" className="mt-3">
              {error}
            </Alert>
          ) : null}
          <Button
            className="mt-4"
            disabled={pending}
            onClick={() =>
              void start({ kind: 'wallet_topup', amountMinor: toMinor(Number(topup), 'NPR') })
            }
          >
            Continue
          </Button>
        </Card>
      </div>
    );
  }

  const shown = packages.data.filter((p) => (kind ? p.kind === kind : p.kind !== 'wallet_topup'));
  const targetType = kind ? TARGET_TYPE[kind] : undefined;

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-semibold">
          {kind ? PRODUCT_KIND_LABELS[kind] : 'Choose a package'}
        </h2>
        {kind ? <p className="text-sm text-muted-foreground">{PRODUCT_KIND_HINTS[kind]}</p> : null}
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {shown.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            No packages are on sale for this yet.{' '}
            <Link href={'/pricing' as Route} className="text-primary">
              See all prices
            </Link>
            .
          </p>
        </Card>
      ) : null}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {shown.map((p) => (
          <Card key={p.id} className={cn(p.highlight && 'border-primary ring-1 ring-primary/30')}>
            <div className="flex h-full flex-col gap-3">
              <div>
                {p.highlight ? <Badge tone="info">Best value</Badge> : null}
                <h3 className="mt-1 font-semibold">{p.name}</h3>
                <p className="text-sm text-muted-foreground">{PRODUCT_KIND_LABELS[p.kind]}</p>
              </div>
              <p className="text-2xl font-semibold">
                {p.priceMinor === 0 ? 'Free' : formatMinor(p.priceMinor, p.currency)}
              </p>
              {p.description ? <p className="text-sm">{p.description}</p> : null}
              <ul className="flex-1 space-y-1 text-sm">
                {p.quantity > 1 ? <li>✓ {p.quantity} included</li> : null}
                {p.durationDays ? <li>✓ {p.durationDays} days</li> : null}
                {p.adViews ? <li>✓ {p.adViews.toLocaleString()} rewarded views</li> : null}
                {p.perks.map((perk) => (
                  <li key={perk}>✓ {perk}</li>
                ))}
              </ul>
              <Button
                disabled={pending}
                onClick={() =>
                  void start({
                    packageId: p.id,
                    ...(target && (targetType ?? TARGET_TYPE[p.kind])
                      ? { targetType: targetType ?? TARGET_TYPE[p.kind], targetId: target }
                      : {}),
                  })
                }
              >
                Choose
              </Button>
            </div>
          </Card>
        ))}
      </div>
    </div>
  );
}
