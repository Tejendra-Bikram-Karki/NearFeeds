'use client';

import { OrderTotals, PayOrder } from '@/components/pay-order';
import { CurrencyPicker, LocalPrice, useLocalCurrency } from '@/lib/currency';
import {
  BILLING_RULES,
  PRODUCT_KIND_HINTS,
  PRODUCT_KIND_LABELS,
  toMinor,
  type ProductKind,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { useRef, useState } from 'react';
import { ApiError, api } from '../../../../../../lib/api-client';
import { useApi } from '../../../../../../lib/use-api';
import { useOrg } from '../../org-shell';
import { type BillingConfig, type OrgOrder, type Package } from '../billing-types';

const TARGET_TYPE: Partial<Record<ProductKind, 'listing' | 'ad'>> = {
  job_post: 'listing',
  listing_post: 'listing',
  premium_job: 'listing',
  featured_listing: 'listing',
  sponsored_ad: 'ad',
};

/**
 * Buy a package (optionally for one job, listing or ad), or add money to the
 * wallet, then pay with the wallet, Nepali gateways, a card, PayPal or a bank transfer.
 */
export function Checkout() {
  const { org } = useOrg();
  const params = useSearchParams();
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
  // One key per visit: a double click or a retry returns the same order.
  const idempotencyKey = useRef<string | null>(null);
  const current = order ?? existing.data;
  const local = useLocalCurrency();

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
          ...(local.currency ? { currency: local.currency } : {}),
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
    return (
      <div className="mx-auto max-w-2xl space-y-5">
        <Card title={`Order ${current.number}`} description={current.title}>
          <OrderTotals order={current} taxLabel={c.taxLabel} taxPercent={c.taxPercent} />
        </Card>
        <PayOrder
          order={current}
          config={c}
          payPath={`/orgs/${org.id}/billing/orders/${current.id}/pay`}
          returnBase={`/employer/${org.id}/billing/orders/${current.id}`}
          allowWallet
          onOrder={(o) => setOrder(o as OrgOrder)}
        />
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
          <p className="mt-2 text-sm text-muted-foreground">
            You pay <LocalPrice minor={toMinor(Number(topup) || 0, 'NPR')} currency="NPR" />
          </p>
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
        <CurrencyPicker className="mt-2 inline-block" />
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
                {p.priceMinor === 0 ? (
                  'Free'
                ) : (
                  <LocalPrice minor={p.priceMinor} currency={p.currency} />
                )}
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
