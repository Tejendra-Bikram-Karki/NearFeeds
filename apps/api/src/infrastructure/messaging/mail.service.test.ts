import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseApiEnv } from '../../config/env';
import { parseSender } from './brevo';
import { MailService } from './mail.service';

const base = {
  NODE_ENV: 'test',
  DATABASE_URL: 'postgresql://u:p@localhost:5432/db',
  REDIS_URL: 'redis://localhost:6379',
  MFA_ENCRYPTION_KEY: Buffer.alloc(32, 1).toString('base64'),
  EMAIL_FROM: 'NearFeeds <no-reply@nearfeeds.com>',
};
const message = { to: 'a@example.com', subject: 'Your code', text: 'Code: 123456 <soon>' };

afterEach(() => vi.unstubAllGlobals());

describe('MailService with BREVO_API_KEY', () => {
  it('sends over the HTTPS API with an HTML copy of the text', async () => {
    const fetchMock = vi.fn(async () => new Response('{"messageId":"1"}', { status: 201 }));
    vi.stubGlobal('fetch', fetchMock);
    await new MailService(parseApiEnv({ ...base, BREVO_API_KEY: 'xkeysib-test' })).send(message);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.brevo.com/v3/smtp/email');
    expect(new Headers(init.headers).get('api-key')).toBe('xkeysib-test');
    expect(JSON.parse(init.body as string)).toMatchObject({
      sender: { email: 'no-reply@nearfeeds.com', name: 'NearFeeds' },
      to: [{ email: 'a@example.com' }],
      subject: 'Your code',
      textContent: 'Code: 123456 <soon>',
      htmlContent: expect.stringContaining('Code: 123456 &#60;soon&#62;'),
    });
  });

  it('turns a refusal into a 503 that does not leak the answer', async () => {
    vi.stubGlobal('fetch', async () =>
      Response.json({ code: 'unauthorized', message: 'Key not found' }, { status: 401 }),
    );
    const mail = new MailService(parseApiEnv({ ...base, BREVO_API_KEY: 'xkeysib-test' }));
    const error = await mail.send(message).catch((e: unknown) => e);
    expect(error).toMatchObject({ status: 503 });
    expect(JSON.stringify(error)).not.toMatch(/xkeysib|Key not found/);
  });

  it('treats an empty key as not set', () => {
    expect(parseApiEnv({ ...base, BREVO_API_KEY: ' ' }).BREVO_API_KEY).toBeUndefined();
  });
});

describe('parseSender', () => {
  it.each([
    ['NearFeeds <no-reply@nearfeeds.com>', { name: 'NearFeeds', email: 'no-reply@nearfeeds.com' }],
    ['"Near Feeds" <a@b.co>', { name: 'Near Feeds', email: 'a@b.co' }],
    ['<a@b.co>', { email: 'a@b.co' }],
    ['a@b.co', { email: 'a@b.co' }],
  ])('reads %s', (from, expected) => expect(parseSender(from)).toEqual(expected));
});
