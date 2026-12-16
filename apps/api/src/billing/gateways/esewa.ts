import { createHmac } from 'node:crypto';
import { safeEqual } from '../../common/crypto';

/**
 * eSewa ePay v2 (https://developer.esewa.com.np/pages/Epay-V2). The browser posts
 * a signed form to eSewa; eSewa redirects back with a signed, base64 JSON `data`
 * parameter. We check that signature and then ask eSewa's status API, so a
 * forged redirect can never mark an order paid.
 */
export const ESEWA_URLS = {
  test: {
    form: 'https://rc-epay.esewa.com.np/api/epay/main/v2/form',
    status: 'https://rc.esewa.com.np/api/epay/transaction/status/',
  },
  live: {
    form: 'https://epay.esewa.com.np/api/epay/main/v2/form',
    status: 'https://epay.esewa.com.np/api/epay/transaction/status/',
  },
} as const;

/** eSewa's public sandbox merchant (from its developer docs, not a secret). */
export const ESEWA_SANDBOX = { productCode: 'EPAYTEST', secretKey: '8gBm/:&EnhH.1/q' } as const;

export function esewaSign(secret: string, fields: Record<string, string>, names: string): string {
  const message = names
    .split(',')
    .map((n) => `${n}=${fields[n] ?? ''}`)
    .join(',');
  return createHmac('sha256', secret).update(message).digest('base64');
}

/** eSewa wants rupees with up to two decimals, as text. */
export const esewaAmount = (minor: number): string => {
  const major = minor / 100;
  return Number.isInteger(major) ? String(major) : major.toFixed(2);
};

export function esewaForm(input: {
  mode: 'test' | 'live';
  productCode: string;
  secretKey: string;
  orderId: string;
  subtotalMinor: number;
  taxMinor: number;
  totalMinor: number;
  successUrl: string;
  failureUrl: string;
}) {
  const fields: Record<string, string> = {
    amount: esewaAmount(input.subtotalMinor),
    tax_amount: esewaAmount(input.taxMinor),
    total_amount: esewaAmount(input.totalMinor),
    transaction_uuid: input.orderId,
    product_code: input.productCode,
    product_service_charge: '0',
    product_delivery_charge: '0',
    success_url: input.successUrl,
    failure_url: input.failureUrl,
    signed_field_names: 'total_amount,transaction_uuid,product_code',
  };
  fields['signature'] = esewaSign(input.secretKey, fields, fields['signed_field_names']!);
  return { url: ESEWA_URLS[input.mode].form, method: 'POST' as const, fields };
}

export interface EsewaCallback {
  status: string;
  transaction_code: string;
  total_amount: string;
  transaction_uuid: string;
  product_code: string;
  signed_field_names: string;
  signature: string;
}

/** Decodes and checks the `data` eSewa sends back. Returns null if it is forged or malformed. */
export function esewaReadCallback(data: string, secretKey: string): EsewaCallback | null {
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(Buffer.from(data, 'base64').toString('utf8')) as Record<string, unknown>;
  } catch {
    return null;
  }
  const fields = Object.fromEntries(
    Object.entries(parsed).map(([k, v]) => [
      k,
      typeof v === 'number' ? String(v) : String(v ?? ''),
    ]),
  );
  const names = fields['signed_field_names'];
  const signature = fields['signature'];
  if (!names || !signature) return null;
  if (!safeEqual(esewaSign(secretKey, fields, names), signature)) return null;
  return fields as unknown as EsewaCallback;
}

/** Same amount whatever the formatting: "1,500.0" and "1500" match 150000 minor. */
export const esewaAmountMatches = (text: string, minor: number): boolean =>
  Math.round(Number(text.replace(/,/g, '')) * 100) === minor;

export async function esewaStatus(input: {
  mode: 'test' | 'live';
  productCode: string;
  orderId: string;
  totalMinor: number;
  fetcher?: typeof fetch;
}): Promise<{ status: string; refId: string | null }> {
  const url = new URL(ESEWA_URLS[input.mode].status);
  url.searchParams.set('product_code', input.productCode);
  url.searchParams.set('total_amount', esewaAmount(input.totalMinor));
  url.searchParams.set('transaction_uuid', input.orderId);
  const res = await (input.fetcher ?? fetch)(url, { signal: AbortSignal.timeout(15_000) });
  const body = (await res.json().catch(() => ({}))) as { status?: string; ref_id?: string | null };
  return { status: body.status ?? 'UNKNOWN', refId: body.ref_id ?? null };
}
