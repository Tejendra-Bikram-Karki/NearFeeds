import { createSign } from 'node:crypto';

/**
 * connectIPS (Nepal Clearing House): pay straight from any Nepali bank
 * account. The browser posts a form signed with the merchant's private key
 * (SHA256withRSA, from the CREDITOR.pfx NCHL issues); afterwards the server
 * checks the transaction with the validation API using the app password.
 * Amounts are paisa. NCHL sends payers back to the success and failure
 * addresses registered for the merchant, with ?TXNID=.
 */
export const CONNECTIPS_URLS = {
  test: {
    gateway: 'https://uat.connectips.com/connectipswebgw/loginpage',
    validate: 'https://uat.connectips.com/connectipswebws/api/creditor/validatetxn',
  },
  live: {
    gateway: 'https://login.connectips.com/connectipswebgw/loginpage',
    validate: 'https://login.connectips.com/connectipswebws/api/creditor/validatetxn',
  },
} as const;

export interface ConnectIpsCreds {
  merchantId: string;
  appId: string;
  appName: string;
  /** PEM private key exported from CREDITOR.pfx. */
  privateKey: string;
  password: string;
}

/** Base64 SHA256withRSA signature of a message. */
export function connectIpsSign(message: string, privateKeyPem: string): string {
  return createSign('RSA-SHA256').update(message, 'utf8').sign(privateKeyPem, 'base64');
}

/** A transaction id NCHL accepts (20 characters at most) that is new on every try. */
export const connectIpsTxnId = (orderNumber: bigint | number, now = Date.now()): string =>
  `NF${orderNumber}T${now.toString(36)}`.slice(0, 20);

/** DD-MM-YYYY in Nepal time. */
export function connectIpsDate(now = new Date()): string {
  const npt = new Date(now.getTime() + (5 * 60 + 45) * 60_000);
  const dd = String(npt.getUTCDate()).padStart(2, '0');
  const mm = String(npt.getUTCMonth() + 1).padStart(2, '0');
  return `${dd}-${mm}-${npt.getUTCFullYear()}`;
}

export function connectIpsForm(input: {
  mode: 'test' | 'live';
  creds: ConnectIpsCreds;
  txnId: string;
  referenceId: string;
  totalMinor: number;
  remarks: string;
  particulars: string;
  gatewayUrl?: string | undefined;
  now?: Date;
}): { url: string; fields: Record<string, string> } {
  const clean = (s: string, n: number) =>
    s
      .replace(/[^A-Za-z0-9 .-]/g, ' ')
      .slice(0, n)
      .trim();
  const fields: Record<string, string> = {
    MERCHANTID: input.creds.merchantId,
    APPID: input.creds.appId,
    APPNAME: input.creds.appName,
    TXNID: input.txnId,
    TXNDATE: connectIpsDate(input.now),
    TXNCRNCY: 'NPR',
    TXNAMT: String(input.totalMinor),
    REFERENCEID: input.referenceId.slice(0, 20),
    REMARKS: clean(input.remarks, 50) || 'NearFeeds',
    PARTICULARS: clean(input.particulars, 100) || 'NearFeeds',
  };
  const message = `${Object.entries(fields)
    .map(([k, v]) => `${k}=${v}`)
    .join(',')},TOKEN=TOKEN`;
  fields['TOKEN'] = connectIpsSign(message, input.creds.privateKey);
  return { url: input.gatewayUrl || CONNECTIPS_URLS[input.mode].gateway, fields };
}

export async function connectIpsValidate(input: {
  mode: 'test' | 'live';
  creds: ConnectIpsCreds;
  referenceId: string;
  totalMinor: number;
  validateUrl?: string | undefined;
  fetcher?: typeof fetch;
}): Promise<{ status: string; description: string | null }> {
  const { creds } = input;
  const token = connectIpsSign(
    `MERCHANTID=${creds.merchantId},APPID=${creds.appId},REFERENCEID=${input.referenceId},TXNAMT=${input.totalMinor}`,
    creds.privateKey,
  );
  const res = await (input.fetcher ?? fetch)(
    input.validateUrl || CONNECTIPS_URLS[input.mode].validate,
    {
      method: 'POST',
      headers: {
        authorization: `Basic ${Buffer.from(`${creds.appId}:${creds.password}`).toString('base64')}`,
        'content-type': 'application/json',
      },
      body: JSON.stringify({
        merchantId: Number(creds.merchantId) || creds.merchantId,
        appId: creds.appId,
        referenceId: input.referenceId,
        txnAmt: String(input.totalMinor),
        token,
      }),
      signal: AbortSignal.timeout(20_000),
    },
  );
  if (!res.ok) throw new Error(`connectIPS answered ${res.status}`);
  const body = (await res.json().catch(() => ({}))) as { status?: string; statusDesc?: string };
  return { status: (body.status ?? 'UNKNOWN').toUpperCase(), description: body.statusDesc ?? null };
}
