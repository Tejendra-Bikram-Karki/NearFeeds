'use client';

import {
  ORDER_STATUS_LABELS,
  PAYMENT_METHOD_LABELS,
  PLATFORM_PERMISSIONS as P,
  PRODUCT_KINDS,
  PRODUCT_KIND_LABELS,
  formatMinor,
  toMajor,
  toMinor,
  type OrderStatus,
  type PaymentMethod,
  type ProductKind,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { usePlatformConfig } from '../../../../lib/platform';
import { useApi } from '../../../../lib/use-api';
import { openDocument } from '../../../../lib/upload';
import { useAdminOverview, useCan } from '../admin-shell';
import { Currencies, SectorRules } from './billing-sectors-fx';
import { STATUS_TONE, TabBar, dateTime, words } from '../admin-ui';

export interface BillingPackage {
  id: string;
  code: string;
  kind: ProductKind;
  name: string;
  description: string | null;
  priceMinor: number;
  currency: string;
  quantity: number;
  durationDays: number | null;
  adViews: number | null;
  perks: string[];
  sectorSlug: string | null;
  isActive: boolean;
  highlight: boolean;
  sortOrder: number;
}

export interface Order {
  id: string;
  number: string;
  organizationId: string;
  organization?: { id: string; name: string; slug: string };
  kind: ProductKind;
  title: string;
  quantity: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  status: OrderStatus;
  method: PaymentMethod | null;
  targetType: string | null;
  targetId: string | null;
  gatewayRef: string | null;
  payerReference: string | null;
  proofDocumentId: string | null;
  baseCurrency: string | null;
  baseSubtotalMinor: number | null;
  baseTaxMinor: number | null;
  note: string | null;
  failureReason: string | null;
  paidAt: string | null;
  refundedAt: string | null;
  expiresAt: string | null;
  createdAt: string;
}

interface Gateway {
  method: PaymentMethod;
  enabled: boolean;
  mode: 'test' | 'live';
  displayName: string;
  instructions: string | null;
  publicConfig: Record<string, string>;
  secretsSet: Record<string, boolean>;
  ready: boolean;
}

interface Overview {
  orders: Record<string, number>;
  last30Days: { currency: string; revenueMinor: number; taxMinor: number; orders: number }[];
  awaitingVerification: number;
}

const SECTIONS = [
  { value: 'orders', label: 'Orders and payments' },
  { value: 'packages', label: 'Packages and prices' },
  { value: 'methods', label: 'Payment methods' },
  { value: 'sectors', label: 'Sectors' },
  { value: 'currencies', label: 'Currencies' },
  { value: 'wallets', label: 'Wallets and credits' },
] as const;
type Section = (typeof SECTIONS)[number]['value'];

export const money = (minor: number, currency: string) => formatMinor(minor, currency);

/** Packages, payment methods, orders, refunds, wallets and free credits. */
export function BillingAdmin() {
  const params = useSearchParams();
  const router = useRouter();
  const section = (SECTIONS.find((s) => s.value === params.get('tab'))?.value ??
    'orders') as Section;
  const overview = useApi<Overview>('/admin/billing/overview');
  const shell = useAdminOverview();
  const platform = usePlatformConfig();

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <Card>
          <p className="text-sm text-muted-foreground">Paid in the last 30 days</p>
          <p className="mt-1 text-2xl font-semibold">
            {overview.data?.last30Days.length
              ? overview.data.last30Days.map((r) => money(r.revenueMinor, r.currency)).join(' · ')
              : '0'}
          </p>
          <p className="text-xs text-muted-foreground">
            {overview.data?.last30Days.reduce((n, r) => n + r.orders, 0) ?? 0} orders, before tax,
            not counting wallet top-ups
          </p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Bank payments to check</p>
          <p className="mt-1 text-2xl font-semibold">{overview.data?.awaitingVerification ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">Payments</p>
          <p className="mt-1 text-2xl font-semibold">
            {platform.payments ? (
              <Badge tone="success">On</Badge>
            ) : (
              <Badge tone="neutral">Off, everything is free</Badge>
            )}
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            Switch charging and payments on in{' '}
            <Link href={'/admin/settings' as Route} className="text-primary hover:underline">
              Settings
            </Link>
            , then choose which sectors pay under Sectors. Pricing stays hidden from the public
            while payments are off.
          </p>
        </Card>
      </div>
      <TabBar
        label="Billing sections"
        tabs={SECTIONS.map((s) => ({
          ...s,
          count: s.value === 'orders' ? shell.data.billing?.awaitingVerification : undefined,
        }))}
        value={section}
        onChange={(v) => router.replace(`/admin/billing?tab=${v}` as Route)}
      />
      {section === 'orders' ? <Orders onChange={overview.reload} /> : null}
      {section === 'packages' ? <Packages /> : null}
      {section === 'methods' ? <Methods /> : null}
      {section === 'sectors' ? <SectorRules /> : null}
      {section === 'currencies' ? <Currencies /> : null}
      {section === 'wallets' ? <Wallets /> : null}
    </div>
  );
}

function Orders({ onChange }: { onChange: () => void }) {
  const [status, setStatus] = useState('awaiting_verification');
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const orders = useApi<Order[]>(
    `/admin/billing/orders?status=${status}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  const can = useCan();
  const shell = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const act = async (path: string, body: object, text: string) => {
    try {
      await api(path, { body });
      setMessage({ tone: 'success', text });
      orders.reload();
      onChange();
      shell.reload();
    } catch (e) {
      setMessage({
        tone: 'danger',
        text: e instanceof ApiError ? e.message : 'Could not do that.',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <TabBar
          label="Order status"
          value={status}
          onChange={setStatus}
          tabs={[
            { value: 'awaiting_verification', label: 'To check' },
            { value: 'paid', label: 'Paid' },
            { value: 'pending', label: 'Unpaid' },
            { value: 'failed', label: 'Failed' },
            { value: 'refunded', label: 'Refunded' },
            { value: 'cancelled', label: 'Cancelled' },
            { value: 'all', label: 'All' },
          ]}
        />
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Input
            aria-label="Search orders"
            placeholder="NF-000123, organization or reference"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {orders.error ? <Alert tone="danger">{orders.error.message}</Alert> : null}
      {orders.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No orders here.</p>
        </Card>
      ) : null}
      <ul className="space-y-3">
        {orders.data?.map((o) => (
          <li key={o.id}>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3 text-sm">
                <div className="space-y-1">
                  <p className="font-semibold">
                    {o.number} · {o.title}
                  </p>
                  <p>
                    {o.organization ? (
                      <Link
                        href={`/companies/${o.organization.slug}` as Route}
                        className="hover:underline"
                      >
                        {o.organization.name}
                      </Link>
                    ) : null}
                    <span className="text-muted-foreground">
                      {' '}
                      · {PRODUCT_KIND_LABELS[o.kind]} ·{' '}
                      {o.method ? PAYMENT_METHOD_LABELS[o.method] : 'No method yet'}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    Created {dateTime(o.createdAt)}
                    {o.paidAt ? ` · paid ${dateTime(o.paidAt)}` : ''}
                    {o.payerReference ? ` · payer reference “${o.payerReference}”` : ''}
                    {o.gatewayRef ? ` · provider ref ${o.gatewayRef}` : ''}
                  </p>
                  {o.failureReason ? (
                    <p className="text-xs text-danger">{o.failureReason}</p>
                  ) : null}
                  {o.note ? <p className="text-xs text-muted-foreground">Note: {o.note}</p> : null}
                </div>
                <div className="text-right">
                  <p className="text-lg font-semibold">{money(o.totalMinor, o.currency)}</p>
                  {o.taxMinor ? (
                    <p className="text-xs text-muted-foreground">
                      incl. {money(o.taxMinor, o.currency)} tax
                    </p>
                  ) : null}
                  {o.baseCurrency ? (
                    <p className="text-xs text-muted-foreground">
                      priced at{' '}
                      {money((o.baseSubtotalMinor ?? 0) + (o.baseTaxMinor ?? 0), o.baseCurrency)}
                    </p>
                  ) : null}
                  <Badge tone={STATUS_TONE[o.status] ?? 'neutral'}>
                    {ORDER_STATUS_LABELS[o.status]}
                  </Badge>
                </div>
              </div>
              <OrderActions order={o} can={can} act={act} />
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrderActions({
  order: o,
  can,
  act,
}: {
  order: Order;
  can: (p: string) => boolean;
  act: (path: string, body: object, text: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<null | 'reject' | 'refund'>(null);
  const [note, setNote] = useState('');
  const [to, setTo] = useState<'wallet' | 'original'>('wallet');

  const buttons = [];
  if (o.proofDocumentId) {
    buttons.push(
      <Button
        key="receipt"
        size="sm"
        variant="outline"
        onClick={() => void openDocument(o.proofDocumentId!)}
      >
        View receipt
      </Button>,
    );
  }
  if (
    o.status === 'pending' &&
    o.method &&
    !['wallet', 'bank_transfer'].includes(o.method) &&
    can(P.ORDERS_VERIFY)
  ) {
    buttons.push(
      <Button
        key="recheck"
        size="sm"
        variant="outline"
        onClick={() =>
          void act(
            `/admin/billing/orders/${o.id}/recheck`,
            {},
            `${o.number} checked with the provider.`,
          )
        }
      >
        Check with provider
      </Button>,
    );
  }
  if (o.status === 'awaiting_verification' && can(P.ORDERS_VERIFY)) {
    buttons.push(
      <Button
        key="approve"
        size="sm"
        onClick={() =>
          void act(
            `/admin/billing/orders/${o.id}/decision`,
            { decision: 'approve' },
            `${o.number} marked paid. What it bought is now active.`,
          )
        }
      >
        Money received, approve
      </Button>,
      <Button key="reject" size="sm" variant="outline" onClick={() => setMode('reject')}>
        Not received, reject
      </Button>,
    );
  }
  if (o.status === 'paid' && can(P.REFUNDS_ISSUE)) {
    buttons.push(
      <Button key="refund" size="sm" variant="outline" onClick={() => setMode('refund')}>
        Refund
      </Button>,
    );
  }
  if (!buttons.length) return null;

  return (
    <div className="mt-3 border-t border-border pt-3 text-sm">
      {mode ? (
        <div className="space-y-2">
          {mode === 'refund' ? (
            <Field id={`to-${o.id}`} label="Refund to">
              <Select
                id={`to-${o.id}`}
                value={to}
                onChange={(e) => setTo(e.target.value as 'wallet' | 'original')}
              >
                <option value="wallet">Their NearFeeds wallet (instant)</option>
                <option value="original">
                  The original payment (
                  {o.method === 'stripe' || o.method === 'paypal'
                    ? 'refunded through the provider now'
                    : 'record it; send the money yourself'}
                  )
                </option>
              </Select>
            </Field>
          ) : null}
          <Textarea
            aria-label="Note"
            rows={2}
            placeholder={mode === 'reject' ? 'Why (they see this)' : 'Why (kept in the record)'}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex gap-2">
            <Button
              size="sm"
              onClick={() =>
                void act(
                  mode === 'reject'
                    ? `/admin/billing/orders/${o.id}/decision`
                    : `/admin/billing/orders/${o.id}/refund`,
                  mode === 'reject'
                    ? { decision: 'reject', note: note.trim() || undefined }
                    : { to, note: note.trim() || undefined },
                  mode === 'reject' ? `${o.number} rejected.` : `${o.number} refunded.`,
                ).then(() => setMode(null))
              }
            >
              Confirm
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setMode(null)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap gap-2">{buttons}</div>
      )}
    </div>
  );
}

function Packages() {
  const list = useApi<BillingPackage[]>('/admin/billing/packages');
  const can = useCan();
  const [editing, setEditing] = useState<BillingPackage | 'new' | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          Everything on the pricing page comes from here. Prices are what organizations pay before
          tax.
        </p>
        {can(P.BILLING_MANAGE) ? (
          <Button size="sm" onClick={() => setEditing('new')}>
            New package
          </Button>
        ) : null}
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {editing ? (
        <PackageEditor
          pkg={editing === 'new' ? null : editing}
          onDone={(text) => {
            setEditing(null);
            setMessage({ tone: 'success', text });
            list.reload();
          }}
          onCancel={() => setEditing(null)}
        />
      ) : null}
      <div className="grid gap-3 md:grid-cols-2">
        {list.data?.map((p) => (
          <Card key={p.id} className={p.isActive ? undefined : 'opacity-60'}>
            <div className="flex items-start justify-between gap-3 text-sm">
              <div className="space-y-1">
                <p className="font-semibold">
                  {p.name} {p.highlight ? <Badge tone="info">Highlighted</Badge> : null}{' '}
                  {!p.isActive ? <Badge>Hidden</Badge> : null}
                </p>
                <p className="text-muted-foreground">
                  {PRODUCT_KIND_LABELS[p.kind]}
                  {p.quantity > 1 ? ` · ${p.quantity} included` : ''}
                  {p.durationDays ? ` · ${p.durationDays} days` : ''}
                  {p.adViews ? ` · ${p.adViews.toLocaleString()} views` : ''}
                  {p.sectorSlug ? ` · ${p.sectorSlug} only` : ''}
                </p>
                {p.perks.length ? (
                  <p className="text-xs text-muted-foreground">{p.perks.join(' · ')}</p>
                ) : null}
              </div>
              <p className="text-lg font-semibold whitespace-nowrap">
                {p.priceMinor === 0 ? 'Free' : money(p.priceMinor, p.currency)}
              </p>
            </div>
            {can(P.BILLING_MANAGE) ? (
              <div className="mt-3 flex gap-2">
                <Button size="sm" variant="outline" onClick={() => setEditing(p)}>
                  Edit
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={async () => {
                    try {
                      await api(`/admin/billing/packages/${p.id}`, {
                        method: 'PATCH',
                        body: { isActive: !p.isActive },
                      });
                      list.reload();
                    } catch (e) {
                      setMessage({
                        tone: 'danger',
                        text: e instanceof ApiError ? e.message : 'Could not save.',
                      });
                    }
                  }}
                >
                  {p.isActive ? 'Hide' : 'Show'}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-danger"
                  onClick={async () => {
                    try {
                      await api(`/admin/billing/packages/${p.id}`, { method: 'DELETE' });
                      setMessage({
                        tone: 'success',
                        text: `${p.name} deleted (or hidden, if it was already bought).`,
                      });
                      list.reload();
                    } catch (e) {
                      setMessage({
                        tone: 'danger',
                        text: e instanceof ApiError ? e.message : 'Could not delete.',
                      });
                    }
                  }}
                >
                  Delete
                </Button>
              </div>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}

function PackageEditor({
  pkg,
  onDone,
  onCancel,
}: {
  pkg: BillingPackage | null;
  onDone: (text: string) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<ProductKind>(pkg?.kind ?? 'job_post');
  const [code, setCode] = useState(pkg?.code ?? '');
  const [name, setName] = useState(pkg?.name ?? '');
  const [description, setDescription] = useState(pkg?.description ?? '');
  const [currency, setCurrency] = useState(pkg?.currency ?? 'NPR');
  const [price, setPrice] = useState(pkg ? String(toMajor(pkg.priceMinor, pkg.currency)) : '');
  const [quantity, setQuantity] = useState(String(pkg?.quantity ?? 1));
  const [days, setDays] = useState(pkg?.durationDays ? String(pkg.durationDays) : '');
  const [views, setViews] = useState(pkg?.adViews ? String(pkg.adViews) : '');
  const [perks, setPerks] = useState((pkg?.perks ?? []).join('\n'));
  const [sector, setSector] = useState(pkg?.sectorSlug ?? '');
  const [highlight, setHighlight] = useState(pkg?.highlight ?? false);
  const [sortOrder, setSortOrder] = useState(String(pkg?.sortOrder ?? 100));
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  const save = async () => {
    setPending(true);
    setError(null);
    const body = {
      name,
      description: description.trim() || undefined,
      currency: currency.toUpperCase(),
      priceMinor: toMinor(Number(price || 0), currency),
      quantity: Number(quantity),
      durationDays: days ? Number(days) : null,
      adViews: views ? Number(views) : null,
      perks: perks
        .split('\n')
        .map((p) => p.trim())
        .filter(Boolean),
      sectorSlug: sector.trim() || null,
      highlight,
      sortOrder: Number(sortOrder),
    };
    try {
      if (pkg) {
        await api(`/admin/billing/packages/${pkg.id}`, { method: 'PATCH', body });
      } else {
        await api('/admin/billing/packages', { body: { ...body, code, kind } });
      }
      onDone(`${name} saved.`);
    } catch (e) {
      setError(
        e instanceof ApiError
          ? [e.message, ...e.fieldErrors.map((f) => f.message)].join(' ')
          : 'Could not save.',
      );
      setPending(false);
    }
  };

  return (
    <Card title={pkg ? `Edit ${pkg.name}` : 'New package'}>
      <div className="grid gap-3 text-sm sm:grid-cols-2">
        <Field id="pk-kind" label="What it sells">
          <Select
            id="pk-kind"
            value={kind}
            disabled={Boolean(pkg)}
            onChange={(e) => setKind(e.target.value as ProductKind)}
          >
            {PRODUCT_KINDS.filter((k) => k !== 'wallet_topup').map((k) => (
              <option key={k} value={k}>
                {PRODUCT_KIND_LABELS[k]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="pk-code" label="Code" hint="Lowercase, used in links and reports.">
          <Input
            id="pk-code"
            value={code}
            disabled={Boolean(pkg)}
            onChange={(e) => setCode(e.target.value)}
          />
        </Field>
        <Field id="pk-name" label="Name">
          <Input id="pk-name" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Field id="pk-price" label="Price">
            <Input
              id="pk-price"
              type="number"
              min={0}
              step="0.01"
              value={price}
              onChange={(e) => setPrice(e.target.value)}
            />
          </Field>
          <Field id="pk-cur" label="Currency">
            <Input
              id="pk-cur"
              maxLength={3}
              value={currency}
              onChange={(e) => setCurrency(e.target.value.toUpperCase())}
            />
          </Field>
        </div>
        <Field
          id="pk-qty"
          label="How many included"
          hint="Posts, verifications or ads in the pack."
        >
          <Input
            id="pk-qty"
            type="number"
            min={1}
            value={quantity}
            onChange={(e) => setQuantity(e.target.value)}
          />
        </Field>
        <Field
          id="pk-days"
          label="Days"
          hint="Boost length, or how long credits last. Blank: no limit."
        >
          <Input
            id="pk-days"
            type="number"
            min={1}
            value={days}
            onChange={(e) => setDays(e.target.value)}
          />
        </Field>
        {kind === 'sponsored_ad' ? (
          <Field id="pk-views" label="Rewarded views">
            <Input
              id="pk-views"
              type="number"
              min={1}
              value={views}
              onChange={(e) => setViews(e.target.value)}
            />
          </Field>
        ) : null}
        <Field
          id="pk-sector"
          label="Only for one sector (optional)"
          hint="A sector slug, e.g. restaurants."
        >
          <Input id="pk-sector" value={sector} onChange={(e) => setSector(e.target.value)} />
        </Field>
        <Field id="pk-desc" label="Description" className="sm:col-span-2">
          <Textarea
            id="pk-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
        </Field>
        <Field id="pk-perks" label="Perks, one per line" className="sm:col-span-2">
          <Textarea
            id="pk-perks"
            rows={3}
            value={perks}
            onChange={(e) => setPerks(e.target.value)}
          />
        </Field>
        <Field id="pk-sort" label="Order on the pricing page">
          <Input
            id="pk-sort"
            type="number"
            min={0}
            value={sortOrder}
            onChange={(e) => setSortOrder(e.target.value)}
          />
        </Field>
        <label className="flex items-center gap-2 self-end pb-3">
          <input
            type="checkbox"
            checked={highlight}
            onChange={(e) => setHighlight(e.target.checked)}
          />
          Highlight as the best value
        </label>
      </div>
      {error ? (
        <Alert tone="danger" className="mt-3">
          {error}
        </Alert>
      ) : null}
      <div className="mt-4 flex gap-2">
        <Button disabled={pending || !name || (!pkg && !code)} onClick={() => void save()}>
          Save package
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </Card>
  );
}

/** The fields each method needs. Secret ones are never shown again once saved. */
const METHOD_FIELDS: Record<
  PaymentMethod,
  { key: string; label: string; secret?: boolean; multiline?: boolean; hint?: string }[]
> = {
  wallet: [],
  esewa: [
    { key: 'productCode', label: 'Merchant (product) code', hint: 'Test mode uses EPAYTEST.' },
    {
      key: 'secretKey',
      label: 'Secret key',
      secret: true,
      hint: 'Test mode uses eSewa’s sandbox key.',
    },
  ],
  khalti: [
    { key: 'publicKey', label: 'Public key' },
    { key: 'secretKey', label: 'Live or test secret key', secret: true },
  ],
  stripe: [
    { key: 'publishableKey', label: 'Publishable key' },
    { key: 'secretKey', label: 'Secret key', secret: true },
    {
      key: 'webhookSecret',
      label: 'Webhook signing secret',
      secret: true,
      hint: 'Point a Stripe webhook for checkout.session.completed at /api/v1/billing/webhooks/stripe.',
    },
  ],
  connectips: [
    {
      key: 'merchantId',
      label: 'Merchant ID',
      hint: 'From NCHL when your merchant account opens.',
    },
    { key: 'appId', label: 'App ID' },
    { key: 'appName', label: 'App name' },
    { key: 'password', label: 'App password', secret: true },
    {
      key: 'privateKey',
      label: 'Private key (PEM from CREDITOR.pfx)',
      secret: true,
      multiline: true,
      hint: 'Export with: openssl pkcs12 -in CREDITOR.pfx -nocerts -nodes. Register /billing/connectips/return and /billing/connectips/cancelled as the success and failure addresses with NCHL.',
    },
  ],
  paypal: [
    { key: 'clientId', label: 'Client ID' },
    { key: 'secret', label: 'Secret', secret: true },
  ],
  bank_transfer: [
    { key: 'bankName', label: 'Bank name' },
    { key: 'accountName', label: 'Account name' },
    { key: 'accountNumber', label: 'Account number' },
    { key: 'branch', label: 'Branch' },
    { key: 'swift', label: 'SWIFT code (international)' },
    { key: 'iban', label: 'IBAN or routing number (international)' },
    {
      key: 'requireReceipt',
      label: 'Ask for a receipt upload',
      hint: 'Type "yes" to require a receipt, "no" to make it optional.',
    },
  ],
};

function Methods() {
  const list = useApi<Gateway[]>('/admin/billing/gateways');
  const can = useCan();
  if (!can(P.PAYMENTS_CONFIGURE)) {
    return (
      <Alert tone="info">Only staff who can configure payments see payment method settings.</Alert>
    );
  }
  return (
    <div className="space-y-3">
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {list.data?.map((g) => (
        <MethodCard key={g.method} gateway={g} onSaved={list.reload} />
      ))}
    </div>
  );
}

function MethodCard({ gateway: g, onSaved }: { gateway: Gateway; onSaved: () => void }) {
  const [open, setOpen] = useState(false);
  const [enabled, setEnabled] = useState(g.enabled);
  const [mode, setMode] = useState(g.mode);
  const [displayName, setDisplayName] = useState(g.displayName);
  const [instructions, setInstructions] = useState(g.instructions ?? '');
  const [values, setValues] = useState<Record<string, string>>({ ...g.publicConfig });
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const fields = METHOD_FIELDS[g.method];

  const save = async () => {
    const publicConfig: Record<string, string> = {};
    const secrets: Record<string, string> = {};
    for (const f of fields) {
      const v = values[f.key] ?? '';
      if (f.secret) {
        if (v) secrets[f.key] = v;
      } else publicConfig[f.key] = v;
    }
    try {
      await api(`/admin/billing/gateways/${g.method}`, {
        method: 'PATCH',
        body: {
          enabled,
          mode,
          displayName,
          instructions: instructions.trim() || null,
          publicConfig,
          secrets,
        },
      });
      setMessage({ tone: 'success', text: 'Saved.' });
      onSaved();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-center justify-between gap-3 text-sm">
        <div>
          <p className="font-semibold">{g.displayName}</p>
          <p className="text-muted-foreground">{PAYMENT_METHOD_LABELS[g.method]}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {g.method !== 'wallet' && g.method !== 'bank_transfer' ? (
            <Badge tone={g.mode === 'live' ? 'success' : 'warning'}>
              {g.mode === 'live' ? 'Live' : 'Test mode'}
            </Badge>
          ) : null}
          <Badge tone={g.enabled ? (g.ready ? 'success' : 'warning') : 'neutral'}>
            {g.enabled ? (g.ready ? 'On' : 'On, missing keys') : 'Off'}
          </Badge>
          <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>
            {open ? 'Close' : 'Set up'}
          </Button>
        </div>
      </div>
      {open ? (
        <div className="mt-4 grid gap-3 border-t border-border pt-4 text-sm sm:grid-cols-2">
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => setEnabled(e.target.checked)}
            />
            Offer this method at checkout
          </label>
          {g.method !== 'wallet' && g.method !== 'bank_transfer' ? (
            <Field id={`mode-${g.method}`} label="Mode">
              <Select
                id={`mode-${g.method}`}
                value={mode}
                onChange={(e) => setMode(e.target.value as 'test' | 'live')}
              >
                <option value="test">Test (no real money)</option>
                <option value="live">Live</option>
              </Select>
            </Field>
          ) : (
            <span />
          )}
          <Field id={`name-${g.method}`} label="Name shown at checkout">
            <Input
              id={`name-${g.method}`}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          {fields.map((f) => (
            <Field
              key={f.key}
              id={`${g.method}-${f.key}`}
              label={f.label}
              hint={
                f.secret
                  ? `${g.secretsSet[f.key] ? 'Saved. Leave blank to keep it.' : 'Not set.'}${f.hint ? ` ${f.hint}` : ''}`
                  : f.hint
              }
            >
              {f.multiline ? (
                <Textarea
                  id={`${g.method}-${f.key}`}
                  rows={3}
                  autoComplete="off"
                  spellCheck={false}
                  className="font-mono text-xs"
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              ) : (
                <Input
                  id={`${g.method}-${f.key}`}
                  type={f.secret ? 'password' : 'text'}
                  autoComplete="off"
                  value={values[f.key] ?? ''}
                  onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))}
                />
              )}
            </Field>
          ))}
          <Field
            id={`ins-${g.method}`}
            label="Instructions for the payer"
            className="sm:col-span-2"
          >
            <Textarea
              id={`ins-${g.method}`}
              rows={2}
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
            />
          </Field>
          <div className="flex items-center gap-3 sm:col-span-2">
            <Button onClick={() => void save()}>Save</Button>
            {message ? (
              <span className={message.tone === 'danger' ? 'text-danger' : 'text-success'}>
                {message.text}
              </span>
            ) : null}
          </div>
        </div>
      ) : null}
    </Card>
  );
}

interface OrgSummary {
  wallet: { balanceMinor: number; currency: string } | null;
  credits: {
    id: string;
    kind: string;
    remaining: number;
    adViews: number | null;
    expiresAt: string | null;
  }[];
  orders: Order[];
}

interface OrgOption {
  id: string;
  name: string;
  slug: string;
}

function Wallets() {
  const can = useCan();
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const orgs = useApi<OrgOption[]>(
    query ? `/admin/organizations?q=${encodeURIComponent(query)}` : null,
  );
  const [org, setOrg] = useState<OrgOption | null>(null);
  const summary = useApi<OrgSummary>(org ? `/admin/billing/organizations/${org.id}` : null);
  const [delta, setDelta] = useState('');
  const [note, setNote] = useState('');
  const [creditKind, setCreditKind] = useState('job_post');
  const [creditQty, setCreditQty] = useState('1');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const currency = summary.data?.wallet?.currency ?? 'NPR';

  const post = async (path: string, body: object, text: string) => {
    try {
      await api(path, { body });
      setMessage({ tone: 'success', text });
      setNote('');
      setDelta('');
      summary.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    }
  };

  return (
    <div className="space-y-4">
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery(q.trim());
        }}
      >
        <Input
          aria-label="Find an organization"
          placeholder="Find an organization by name"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="submit" variant="outline">
          Find
        </Button>
      </form>
      {orgs.data && !org ? (
        <ul className="space-y-1 text-sm">
          {orgs.data.map((o) => (
            <li key={o.id}>
              <button
                type="button"
                className="text-primary hover:underline"
                onClick={() => setOrg(o)}
              >
                {o.name}
              </button>
            </li>
          ))}
          {orgs.data.length === 0 ? <li className="text-muted-foreground">No match.</li> : null}
        </ul>
      ) : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {org && summary.data ? (
        <div className="grid gap-4 md:grid-cols-2">
          <Card
            title={org.name}
            description={`Wallet: ${money(summary.data.wallet?.balanceMinor ?? 0, currency)}`}
            actions={
              <Button size="sm" variant="ghost" onClick={() => setOrg(null)}>
                Change
              </Button>
            }
          >
            <h3 className="text-sm font-medium">Credits left</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {summary.data.credits.map((c) => (
                <li key={c.id}>
                  {PRODUCT_KIND_LABELS[c.kind as ProductKind] ?? words(c.kind)}: {c.remaining} left
                  {c.expiresAt ? ` · until ${dateTime(c.expiresAt)}` : ''}
                </li>
              ))}
              {summary.data.credits.length === 0 ? (
                <li className="text-muted-foreground">None.</li>
              ) : null}
            </ul>
            <h3 className="mt-4 text-sm font-medium">Recent orders</h3>
            <ul className="mt-1 space-y-1 text-sm">
              {summary.data.orders.slice(0, 10).map((o) => (
                <li key={o.id}>
                  {o.number} · {o.title} · {money(o.totalMinor, o.currency)} ·{' '}
                  {ORDER_STATUS_LABELS[o.status]}
                </li>
              ))}
            </ul>
          </Card>
          {can(P.BILLING_MANAGE) ? (
            <Card title="Adjust">
              <div className="space-y-3 text-sm">
                <Field
                  id="w-delta"
                  label={`Add to or take from the wallet (${currency})`}
                  hint="Use a minus sign to take money out."
                >
                  <Input
                    id="w-delta"
                    type="number"
                    step="0.01"
                    value={delta}
                    onChange={(e) => setDelta(e.target.value)}
                  />
                </Field>
                <div className="grid grid-cols-2 gap-2">
                  <Field id="c-kind" label="Or give free credits">
                    <Select
                      id="c-kind"
                      value={creditKind}
                      onChange={(e) => setCreditKind(e.target.value)}
                    >
                      {(
                        ['job_post', 'listing_post', 'org_verification', 'sponsored_ad'] as const
                      ).map((k) => (
                        <option key={k} value={k}>
                          {PRODUCT_KIND_LABELS[k]}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field id="c-qty" label="How many">
                    <Input
                      id="c-qty"
                      type="number"
                      min={1}
                      value={creditQty}
                      onChange={(e) => setCreditQty(e.target.value)}
                    />
                  </Field>
                </div>
                <Field id="w-note" label="Why (kept in the record)">
                  <Input id="w-note" value={note} onChange={(e) => setNote(e.target.value)} />
                </Field>
                <div className="flex flex-wrap gap-2">
                  <Button
                    disabled={!delta || note.trim().length < 3}
                    onClick={() =>
                      void post(
                        `/admin/billing/organizations/${org.id}/wallet`,
                        { deltaMinor: toMinor(Number(delta), currency), note },
                        'Wallet updated.',
                      )
                    }
                  >
                    Adjust wallet
                  </Button>
                  <Button
                    variant="outline"
                    disabled={note.trim().length < 3}
                    onClick={() =>
                      void post(
                        `/admin/billing/organizations/${org.id}/credits`,
                        {
                          kind: creditKind,
                          quantity: Number(creditQty),
                          adViews: creditKind === 'sponsored_ad' ? 1000 : undefined,
                          note,
                        },
                        'Credits given.',
                      )
                    }
                  >
                    Give credits
                  </Button>
                </div>
              </div>
            </Card>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
