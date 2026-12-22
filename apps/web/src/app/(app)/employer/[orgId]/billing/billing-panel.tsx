'use client';

import {
  ORGANIZATION_PERMISSIONS as O,
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PRODUCT_KIND_LABELS,
  formatMinor,
} from '@nearfeeds/constants';
import { Alert, Badge, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';
import { type BillingConfig, type OrgOrder, checkoutHref } from './billing-types';

interface Summary {
  wallet: { balanceMinor: number; currency: string } | null;
  credits: {
    id: string;
    kind: keyof typeof PRODUCT_KIND_LABELS;
    remaining: number;
    adViews: number | null;
    expiresAt: string | null;
  }[];
  orders: OrgOrder[];
}

const TONE: Record<string, 'success' | 'warning' | 'danger' | 'neutral' | 'info'> = {
  paid: 'success',
  pending: 'warning',
  awaiting_verification: 'warning',
  failed: 'danger',
  cancelled: 'neutral',
  refunded: 'info',
};

/** The organization's wallet, prepaid credits and order history. */
export function BillingPanel() {
  const { org, can } = useOrg();
  const summary = useApi<Summary>(`/orgs/${org.id}/billing`);
  const config = useApi<BillingConfig>('/billing/config');
  const d = summary.data;
  const currency = d?.wallet?.currency ?? 'NPR';
  const canBuy = can(O.BILLING_MANAGE) || can(O.JOBS_WRITE);

  return (
    <div className="space-y-6">
      {config.data && !config.data.paymentsOpen ? (
        <Alert tone="info">
          NearFeeds is free right now: jobs and listings go straight to review without paying.
          Packages and the wallet start working when NearFeeds turns payments on.
        </Alert>
      ) : null}
      {summary.error ? <Alert tone="danger">{summary.error.message}</Alert> : null}
      <div className="grid gap-4 md:grid-cols-3">
        <Card title="Wallet">
          <p className="text-3xl font-semibold">
            {formatMinor(d?.wallet?.balanceMinor ?? 0, currency)}
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            Pay for anything instantly from here.
          </p>
          {canBuy && config.data?.paymentsOpen ? (
            <Link
              href={checkoutHref(org.id, { kind: 'wallet_topup' }) as Route}
              className={`${buttonVariants({ size: 'sm' })} mt-4`}
            >
              Add money
            </Link>
          ) : null}
        </Card>
        <Card title="Prepaid credits" className="md:col-span-2">
          {d?.credits.length ? (
            <ul className="space-y-1 text-sm">
              {d.credits.map((c) => (
                <li key={c.id} className="flex justify-between gap-3">
                  <span>
                    {PRODUCT_KIND_LABELS[c.kind]}
                    {c.adViews ? ` (${c.adViews.toLocaleString()} views each)` : ''}
                  </span>
                  <span className="font-medium">
                    {c.remaining} left
                    {c.expiresAt
                      ? ` · until ${new Date(c.expiresAt).toLocaleDateString('en-GB')}`
                      : ''}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              No credits. Buy a pack of job posts, listings or ads to publish without paying each
              time.
            </p>
          )}
          {canBuy && config.data?.paymentsOpen ? (
            <Link
              href={'/pricing' as Route}
              className={`${buttonVariants({ size: 'sm', variant: 'outline' })} mt-4`}
            >
              See packages and prices
            </Link>
          ) : null}
        </Card>
      </div>
      <Card title="Orders and receipts">
        {d?.orders.length ? (
          <ul className="divide-y divide-border text-sm">
            {d.orders.map((o) => (
              <li key={o.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div>
                  <p className="font-medium">
                    {o.number} · {o.title}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(o.createdAt).toLocaleString('en-GB')}
                    {o.method ? ` · ${PAYMENT_METHOD_LABELS[o.method]}` : ''}
                    {o.failureReason ? ` · ${o.failureReason}` : ''}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-semibold">{formatMinor(o.totalMinor, o.currency)}</span>
                  <Badge tone={TONE[o.status] ?? 'neutral'}>{ORDER_STATUS_LABELS[o.status]}</Badge>
                  {o.status === 'pending' && canBuy ? (
                    <Link
                      href={`/employer/${org.id}/billing/checkout?order=${o.id}` as Route}
                      className="text-primary hover:underline"
                    >
                      Pay
                    </Link>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No orders yet.</p>
        )}
      </Card>
    </div>
  );
}
