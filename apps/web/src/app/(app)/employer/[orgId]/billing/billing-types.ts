import type { OrderStatus, PaymentMethod, ProductKind } from '@nearfeeds/constants';

export interface Package {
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
  highlight: boolean;
}

export interface BillingConfig {
  paymentsOpen: boolean;
  premiumEnabled: boolean;
  required: Record<
    'job_post' | 'listing_post' | 'org_verification' | 'sponsored_ad' | 'event_hosting',
    boolean
  >;
  sectorRules: Record<string, 'required' | 'free'>;
  taxPercent: number;
  taxLabel: string;
  methods: {
    method: PaymentMethod;
    displayName: string;
    instructions: string | null;
    mode: 'test' | 'live';
    currencies: readonly string[] | null;
    receiptRequired: boolean;
  }[];
}

export interface OrgOrder {
  id: string;
  number: string;
  kind: ProductKind;
  title: string;
  quantity: number;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  currency: string;
  baseCurrency: string | null;
  baseSubtotalMinor: number | null;
  baseTaxMinor: number | null;
  fxRate: number | null;
  status: OrderStatus;
  method: PaymentMethod | null;
  targetType: string | null;
  targetId: string | null;
  payerReference: string | null;
  failureReason: string | null;
  paidAt: string | null;
  expiresAt: string;
  createdAt: string;
}

export type NextStep =
  | { type: 'done' }
  | { type: 'redirect'; url: string }
  | { type: 'form'; url: string; fields: Record<string, string> }
  | {
      type: 'bank_details';
      details: Record<string, string>;
      instructions: string | null;
      receiptRequired: boolean;
    };

/** Where to buy something for this organization. */
export const checkoutHref = (
  orgId: string,
  q: { kind?: string; target?: string; package?: string },
) => {
  const sp = new URLSearchParams();
  for (const [k, v] of Object.entries(q)) if (v) sp.set(k, v);
  return `/employer/${orgId}/billing/checkout?${sp.toString()}`;
};

/** Sends the browser to a payment provider with a signed form (eSewa). */
export function submitForm(url: string, fields: Record<string, string>) {
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = url;
  for (const [name, value] of Object.entries(fields)) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}
