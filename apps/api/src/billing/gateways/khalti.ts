/**
 * Khalti ePayment (KPG-2, https://docs.khalti.com/khalti-epayment). The server
 * starts a payment and gets a `pidx` and a payment page; after paying, Khalti
 * redirects back and we confirm with the lookup API. Amounts are in paisa.
 */
export const KHALTI_BASE = {
  test: 'https://dev.khalti.com/api/v2',
  live: 'https://khalti.com/api/v2',
} as const;

export async function khaltiInitiate(input: {
  mode: 'test' | 'live';
  secretKey: string;
  orderId: string;
  orderName: string;
  totalMinor: number;
  returnUrl: string;
  websiteUrl: string;
  customer?: { name: string; email?: string | null; phone?: string | null };
  fetcher?: typeof fetch;
}): Promise<{ pidx: string; paymentUrl: string }> {
  const res = await (input.fetcher ?? fetch)(`${KHALTI_BASE[input.mode]}/epayment/initiate/`, {
    method: 'POST',
    headers: { authorization: `Key ${input.secretKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      return_url: input.returnUrl,
      website_url: input.websiteUrl,
      amount: input.totalMinor,
      purchase_order_id: input.orderId,
      purchase_order_name: input.orderName.slice(0, 100),
      ...(input.customer
        ? {
            customer_info: {
              name: input.customer.name,
              ...(input.customer.email ? { email: input.customer.email } : {}),
              ...(input.customer.phone ? { phone: input.customer.phone } : {}),
            },
          }
        : {}),
    }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    pidx?: string;
    payment_url?: string;
    detail?: string;
  };
  if (!res.ok || !body.pidx || !body.payment_url) {
    throw new Error(body.detail ?? `Khalti answered ${res.status}`);
  }
  return { pidx: body.pidx, paymentUrl: body.payment_url };
}

export async function khaltiLookup(input: {
  mode: 'test' | 'live';
  secretKey: string;
  pidx: string;
  fetcher?: typeof fetch;
}): Promise<{ status: string; totalAmount: number | null; transactionId: string | null }> {
  const res = await (input.fetcher ?? fetch)(`${KHALTI_BASE[input.mode]}/epayment/lookup/`, {
    method: 'POST',
    headers: { authorization: `Key ${input.secretKey}`, 'content-type': 'application/json' },
    body: JSON.stringify({ pidx: input.pidx }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as {
    status?: string;
    total_amount?: number;
    transaction_id?: string | null;
  };
  return {
    status: body.status ?? 'Unknown',
    totalAmount: typeof body.total_amount === 'number' ? body.total_amount : null,
    transactionId: body.transaction_id ?? null,
  };
}
