import { minorDigits } from '@nearfeeds/constants';

/**
 * PayPal Checkout (Orders v2), called over its REST API. The payer approves on
 * PayPal and comes back with ?token=<PayPal order id>; the server then
 * captures. Nothing is taken until the capture, so an abandoned approval
 * costs nobody anything.
 */
export const PAYPAL_BASE = {
  test: 'https://api-m.sandbox.paypal.com',
  live: 'https://api-m.paypal.com',
} as const;

interface Creds {
  mode: 'test' | 'live';
  clientId: string;
  secret: string;
  fetcher?: typeof fetch;
}

/** 1250 USD cents -> "12.50"; 500 JPY -> "500". */
export function paypalAmount(minor: number, currency: string): string {
  const d = minorDigits(currency);
  return (minor / 10 ** d).toFixed(d);
}

async function token(c: Creds): Promise<string> {
  const res = await (c.fetcher ?? fetch)(`${PAYPAL_BASE[c.mode]}/v1/oauth2/token`, {
    method: 'POST',
    headers: {
      authorization: `Basic ${Buffer.from(`${c.clientId}:${c.secret}`).toString('base64')}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as { access_token?: string };
  if (!res.ok || !body.access_token) throw new Error(`PayPal sign-in answered ${res.status}`);
  return body.access_token;
}

export async function paypalCreateOrder(
  c: Creds & {
    orderId: string;
    title: string;
    totalMinor: number;
    currency: string;
    returnUrl: string;
    cancelUrl: string;
  },
): Promise<{ id: string; approveUrl: string }> {
  const res = await (c.fetcher ?? fetch)(`${PAYPAL_BASE[c.mode]}/v2/checkout/orders`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${await token(c)}`,
      'content-type': 'application/json',
      'paypal-request-id': `nf-${c.orderId}-${c.currency}-${c.totalMinor}`,
    },
    body: JSON.stringify({
      intent: 'CAPTURE',
      purchase_units: [
        {
          reference_id: c.orderId,
          custom_id: c.orderId,
          description: c.title.slice(0, 127),
          amount: { currency_code: c.currency, value: paypalAmount(c.totalMinor, c.currency) },
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            brand_name: 'NearFeeds',
            shipping_preference: 'NO_SHIPPING',
            user_action: 'PAY_NOW',
            return_url: c.returnUrl,
            cancel_url: c.cancelUrl,
          },
        },
      },
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    id?: string;
    links?: { rel: string; href: string }[];
    message?: string;
  };
  const approve = body.links?.find((l) => l.rel === 'payer-action' || l.rel === 'approve')?.href;
  if (!res.ok || !body.id || !approve)
    throw new Error(body.message ?? `PayPal answered ${res.status}`);
  return { id: body.id, approveUrl: approve };
}

export interface PaypalResult {
  status: string;
  customId: string | null;
  captureId: string | null;
  amountMinor: number | null;
  currency: string | null;
}

function readOrder(body: {
  status?: string;
  purchase_units?: {
    custom_id?: string;
    payments?: {
      captures?: { id: string; status: string; amount: { value: string; currency_code: string } }[];
    };
  }[];
}): PaypalResult {
  const unit = body.purchase_units?.[0];
  const cap = unit?.payments?.captures?.find((x) => x.status === 'COMPLETED');
  const currency = cap?.amount.currency_code ?? null;
  return {
    status: cap ? 'COMPLETED' : (body.status ?? 'UNKNOWN'),
    customId: unit?.custom_id ?? null,
    captureId: cap?.id ?? null,
    amountMinor:
      cap && currency ? Math.round(Number(cap.amount.value) * 10 ** minorDigits(currency)) : null,
    currency,
  };
}

/** Captures an approved order. Capturing twice returns the first capture. */
export async function paypalCapture(c: Creds & { paypalOrderId: string }): Promise<PaypalResult> {
  const base = `${PAYPAL_BASE[c.mode]}/v2/checkout/orders/${encodeURIComponent(c.paypalOrderId)}`;
  const auth = `Bearer ${await token(c)}`;
  const res = await (c.fetcher ?? fetch)(`${base}/capture`, {
    method: 'POST',
    headers: {
      authorization: auth,
      'content-type': 'application/json',
      'paypal-request-id': `nf-capture-${c.paypalOrderId}`,
    },
    signal: AbortSignal.timeout(20_000),
  });
  if (res.ok) return readOrder((await res.json()) as never);
  // Already captured, not yet approved, or declined: read the order as it stands.
  const got = await (c.fetcher ?? fetch)(base, {
    headers: { authorization: auth },
    signal: AbortSignal.timeout(15_000),
  });
  if (!got.ok) throw new Error(`PayPal answered ${got.status}`);
  return readOrder((await got.json()) as never);
}

export async function paypalRefund(
  c: Creds & { captureId: string; amountMinor: number; currency: string; orderId: string },
): Promise<void> {
  const res = await (c.fetcher ?? fetch)(
    `${PAYPAL_BASE[c.mode]}/v2/payments/captures/${encodeURIComponent(c.captureId)}/refund`,
    {
      method: 'POST',
      headers: {
        authorization: `Bearer ${await token(c)}`,
        'content-type': 'application/json',
        'paypal-request-id': `nf-refund-${c.orderId}`,
      },
      body: JSON.stringify({
        amount: { value: paypalAmount(c.amountMinor, c.currency), currency_code: c.currency },
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!res.ok) {
    const body = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(body.message ?? `PayPal answered ${res.status}`);
  }
}
