import { createHmac, createVerify, generateKeyPairSync } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import {
  ESEWA_SANDBOX,
  esewaAmount,
  esewaAmountMatches,
  esewaForm,
  esewaReadCallback,
  esewaSign,
  esewaStatus,
} from './esewa';
import { connectIpsDate, connectIpsForm, connectIpsTxnId } from './connectips';
import { khaltiLookup } from './khalti';
import { paypalAmount, paypalCapture } from './paypal';
import { stripeVerifyWebhook } from './stripe';

describe('eSewa', () => {
  it('signs like the eSewa developer guide', () => {
    expect(
      esewaSign(
        ESEWA_SANDBOX.secretKey,
        { total_amount: '110', transaction_uuid: '241028', product_code: 'EPAYTEST' },
        'total_amount,transaction_uuid,product_code',
      ),
    ).toBe('i94zsd3oXF6ZsSr/kGqT4sSzYQzjj1W/waxjWyRwaME=');
  });

  it('formats amounts and builds a signed form', () => {
    expect(esewaAmount(150000)).toBe('1500');
    expect(esewaAmount(150050)).toBe('1500.50');
    const form = esewaForm({
      mode: 'test',
      ...ESEWA_SANDBOX,
      orderId: 'order-1',
      subtotalMinor: 100000,
      taxMinor: 13000,
      totalMinor: 113000,
      successUrl: 'https://nearfeeds.test/ok',
      failureUrl: 'https://nearfeeds.test/no',
    });
    expect(form.url).toContain('rc-epay.esewa.com.np');
    expect(form.fields['total_amount']).toBe('1130');
    expect(form.fields['signature']).toBe(
      esewaSign(ESEWA_SANDBOX.secretKey, form.fields, 'total_amount,transaction_uuid,product_code'),
    );
  });

  it('accepts a genuine callback and rejects a forged one', () => {
    const fields = {
      status: 'COMPLETE',
      transaction_code: '000AWEO',
      total_amount: '1,130.0',
      transaction_uuid: 'order-1',
      product_code: 'EPAYTEST',
      signed_field_names: 'transaction_code,status,total_amount,transaction_uuid,product_code',
    };
    const signature = esewaSign(ESEWA_SANDBOX.secretKey, fields, fields.signed_field_names);
    const encode = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64');
    const cb = esewaReadCallback(encode({ ...fields, signature }), ESEWA_SANDBOX.secretKey);
    expect(cb?.transaction_uuid).toBe('order-1');
    expect(esewaAmountMatches(cb!.total_amount, 113000)).toBe(true);
    expect(esewaAmountMatches(cb!.total_amount, 113001)).toBe(false);
    expect(
      esewaReadCallback(
        encode({ ...fields, total_amount: '1', signature }),
        ESEWA_SANDBOX.secretKey,
      ),
    ).toBeNull();
    expect(esewaReadCallback('not base64 json', ESEWA_SANDBOX.secretKey)).toBeNull();
  });

  it('asks the status API with the order total', async () => {
    const fetcher = vi.fn(async () => Response.json({ status: 'COMPLETE', ref_id: 'R1' }));
    const r = await esewaStatus({
      mode: 'test',
      productCode: 'EPAYTEST',
      orderId: 'order-1',
      totalMinor: 113000,
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(r).toEqual({ status: 'COMPLETE', refId: 'R1' });
    const url = String((fetcher.mock.calls[0] as unknown[])[0]);
    expect(url).toContain('total_amount=1130');
    expect(url).toContain('transaction_uuid=order-1');
  });
});

describe('Khalti', () => {
  it('reads the lookup answer', async () => {
    const fetcher = vi.fn(async () =>
      Response.json({ status: 'Completed', total_amount: 113000, transaction_id: 'T1' }),
    );
    const r = await khaltiLookup({
      mode: 'test',
      secretKey: 'k',
      pidx: 'p',
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(r).toEqual({ status: 'Completed', totalAmount: 113000, transactionId: 'T1' });
    const init = (fetcher.mock.calls[0] as unknown[])[1] as RequestInit;
    expect((init.headers as Record<string, string>)['authorization']).toBe('Key k');
  });
});

describe('Stripe webhooks', () => {
  const secret = 'whsec_test';
  const body = '{"id":"evt_1"}';
  const sign = (t: number, b = body) =>
    `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${b}`).digest('hex')}`;

  it('accepts a fresh, correct signature', () => {
    expect(stripeVerifyWebhook(body, sign(1000), secret, 1010)).toBe(true);
  });

  it('rejects a changed body, an old timestamp or no header', () => {
    expect(stripeVerifyWebhook('{"id":"evt_2"}', sign(1000), secret, 1010)).toBe(false);
    expect(stripeVerifyWebhook(body, sign(1000), secret, 2000)).toBe(false);
    expect(stripeVerifyWebhook(body, undefined, secret)).toBe(false);
  });
});

describe('connectIPS', () => {
  it('signs the form with the merchant key and keeps ids within limits', async () => {
    const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
    const pem = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString();
    const txn = connectIpsTxnId(123456n, 1_767_225_600_000);
    expect(txn.length).toBeLessThanOrEqual(20);
    expect(connectIpsDate(new Date('2026-12-31T20:00:00Z'))).toBe('01-01-2027');
    const form = connectIpsForm({
      mode: 'test',
      creds: {
        merchantId: '27',
        appId: 'MER-27-APP-1',
        appName: 'NearFeeds',
        privateKey: pem,
        password: 'x',
      },
      txnId: txn,
      referenceId: txn,
      totalMinor: 50000,
      remarks: 'NF-000001',
      particulars: 'Event hosting: Tech meetup!',
      now: new Date('2026-12-20T00:00:00Z'),
    });
    expect(form.url).toContain('uat.connectips.com');
    expect(form.fields['TXNAMT']).toBe('50000');
    expect(form.fields['PARTICULARS']).toBe('Event hosting  Tech meetup');
    const message = `MERCHANTID=27,APPID=MER-27-APP-1,APPNAME=NearFeeds,TXNID=${txn},TXNDATE=20-12-2026,TXNCRNCY=NPR,TXNAMT=50000,REFERENCEID=${txn},REMARKS=NF-000001,PARTICULARS=Event hosting  Tech meetup,TOKEN=TOKEN`;
    expect(
      createVerify('RSA-SHA256').update(message).verify(publicKey, form.fields['TOKEN']!, 'base64'),
    ).toBe(true);
  });
});

describe('PayPal', () => {
  it('formats amounts and reads a completed capture', async () => {
    expect(paypalAmount(1250, 'USD')).toBe('12.50');
    expect(paypalAmount(500, 'JPY')).toBe('500');
    const fetcher = vi.fn(async (url: string) =>
      url.endsWith('/token')
        ? new Response(JSON.stringify({ access_token: 't' }))
        : new Response(
            JSON.stringify({
              status: 'COMPLETED',
              purchase_units: [
                {
                  custom_id: 'order-1',
                  payments: {
                    captures: [
                      {
                        id: 'CAP1',
                        status: 'COMPLETED',
                        amount: { value: '12.50', currency_code: 'USD' },
                      },
                    ],
                  },
                },
              ],
            }),
          ),
    );
    const r = await paypalCapture({
      mode: 'test',
      clientId: 'id',
      secret: 's',
      paypalOrderId: 'PP1',
      fetcher: fetcher as unknown as typeof fetch,
    });
    expect(r).toEqual({
      status: 'COMPLETED',
      customId: 'order-1',
      captureId: 'CAP1',
      amountMinor: 1250,
      currency: 'USD',
    });
  });
});
