import { createHmac } from 'node:crypto';
import { safeEqual } from '../../common/crypto';

/**
 * Stripe Checkout for cards worldwide, called over its REST API (no SDK).
 * Amounts are minor units, as Stripe expects (zero-decimal currencies included).
 * A Checkout Session is confirmed by reading it back from Stripe, and the
 * `checkout.session.completed` webhook is checked with the endpoint secret.
 */
const API = 'https://api.stripe.com/v1';

export async function stripeCreateSession(input: {
  secretKey: string;
  orderId: string;
  title: string;
  totalMinor: number;
  currency: string;
  successUrl: string;
  cancelUrl: string;
  email?: string | null;
  fetcher?: typeof fetch;
}): Promise<{ id: string; url: string }> {
  const form = new URLSearchParams({
    mode: 'payment',
    client_reference_id: input.orderId,
    'metadata[order_id]': input.orderId,
    'payment_intent_data[metadata][order_id]': input.orderId,
    success_url: input.successUrl,
    cancel_url: input.cancelUrl,
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': input.currency.toLowerCase(),
    'line_items[0][price_data][unit_amount]': String(input.totalMinor),
    'line_items[0][price_data][product_data][name]': input.title.slice(0, 200),
  });
  if (input.email) form.set('customer_email', input.email);
  const res = await (input.fetcher ?? fetch)(`${API}/checkout/sessions`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': `nf-order-${input.orderId}`,
    },
    body: form,
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    url?: string;
    error?: { message?: string };
  };
  if (!res.ok || !body.id || !body.url) {
    throw new Error(body.error?.message ?? `Stripe answered ${res.status}`);
  }
  return { id: body.id, url: body.url };
}

export interface StripeSession {
  id: string;
  payment_status: string;
  amount_total: number | null;
  currency: string | null;
  client_reference_id: string | null;
  payment_intent: string | null;
}

export async function stripeGetSession(input: {
  secretKey: string;
  sessionId: string;
  fetcher?: typeof fetch;
}): Promise<StripeSession> {
  const res = await (input.fetcher ?? fetch)(
    `${API}/checkout/sessions/${encodeURIComponent(input.sessionId)}`,
    {
      headers: { authorization: `Bearer ${input.secretKey}` },
      signal: AbortSignal.timeout(15_000),
    },
  );
  if (!res.ok) throw new Error(`Stripe answered ${res.status}`);
  return (await res.json()) as StripeSession;
}

export async function stripeRefund(input: {
  secretKey: string;
  paymentIntent: string;
  amountMinor: number;
  orderId: string;
  fetcher?: typeof fetch;
}): Promise<void> {
  const res = await (input.fetcher ?? fetch)(`${API}/refunds`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${input.secretKey}`,
      'content-type': 'application/x-www-form-urlencoded',
      'idempotency-key': `nf-refund-${input.orderId}`,
    },
    body: new URLSearchParams({
      payment_intent: input.paymentIntent,
      amount: String(input.amountMinor),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { error?: { message?: string } };
    throw new Error(body.error?.message ?? `Stripe answered ${res.status}`);
  }
}

/**
 * Checks a Stripe-Signature header (t=...,v1=...) against the raw body.
 * Rejects signatures older than five minutes to stop replays.
 */
export function stripeVerifyWebhook(
  rawBody: Buffer | string,
  header: string | undefined,
  secret: string,
  nowSeconds = Math.floor(Date.now() / 1000),
): boolean {
  if (!header) return false;
  const parts = Object.fromEntries(
    header.split(',').map((p) => {
      const i = p.indexOf('=');
      return [p.slice(0, i).trim(), p.slice(i + 1).trim()];
    }),
  );
  const t = Number(parts['t']);
  const signatures = header
    .split(',')
    .filter((p) => p.trim().startsWith('v1='))
    .map((p) => p.trim().slice(3));
  if (!Number.isFinite(t) || !signatures.length || Math.abs(nowSeconds - t) > 300) return false;
  const expected = createHmac('sha256', secret)
    .update(`${t}.${typeof rawBody === 'string' ? rawBody : rawBody.toString('utf8')}`)
    .digest('hex');
  return signatures.some((s) => safeEqual(s, expected));
}
