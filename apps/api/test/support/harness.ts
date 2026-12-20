import 'reflect-metadata';
import { randomInt, randomUUID } from 'node:crypto';
import type { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { CSRF_COOKIE, CSRF_HEADER } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import request from 'supertest';
import { AppModule } from '../../src/app.module';
import { hotp, totpStep } from '../../src/identity/totp';
import { configureApp } from '../../src/bootstrap';
import { loadLocalEnvFile } from '../../src/config/env';
import { PRISMA } from '../../src/infrastructure/database.module';
import { MailService, type MailMessage } from '../../src/infrastructure/messaging/mail.service';
import { SmsService } from '../../src/infrastructure/messaging/sms.service';

/** Captures outgoing email and SMS so tests can read verification codes. */
export class Outbox {
  readonly messages: { to: string; text: string }[] = [];

  lastCode(to: string): string {
    const message = this.messages.findLast((m) => m.to === to);
    const code = message?.text.match(/\b(\d{6})\b/)?.[1];
    if (!code) throw new Error(`No code sent to ${to}`);
    return code;
  }
}

export interface Harness {
  app: INestApplication;
  prisma: PrismaClient;
  outbox: Outbox;
  close(): Promise<void>;
}

export async function createHarness(): Promise<Harness> {
  loadLocalEnvFile();
  process.env['LOG_LEVEL'] = 'warn';
  process.env['SWAGGER_ENABLED'] = 'true';
  process.env['SMS_PROVIDER'] = 'log';
  process.env['MFA_ENCRYPTION_KEY'] ??= Buffer.alloc(32, 7).toString('base64');
  process.env['S3_ENDPOINT'] ??= 'http://localhost:8333';
  process.env['S3_FORCE_PATH_STYLE'] ??= 'true';

  const outbox = new Outbox();
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(MailService)
    .useValue({
      send: (m: MailMessage) => {
        outbox.messages.push({ to: m.to, text: m.text });
        return Promise.resolve();
      },
      onApplicationShutdown: () => undefined,
    })
    .overrideProvider(SmsService)
    .useValue({
      available: true,
      assertAvailable: () => undefined,
      send: (to: string, text: string) => {
        outbox.messages.push({ to, text });
        return Promise.resolve();
      },
    })
    .compile();
  const app = moduleRef.createNestApplication({ bufferLogs: true, rawBody: true });
  configureApp(app);
  await app.init();
  return {
    app,
    prisma: app.get<PrismaClient>(PRISMA),
    outbox,
    close: () => app.close(),
  };
}

/** A random documentation-range IP so rate limits never collide between tests or runs. */
export function randomIp(): string {
  return `198.51.${randomInt(0, 255)}.${randomInt(1, 254)}`;
}

export function uniqueEmail(label: string): string {
  return `${label}-${randomUUID().slice(0, 8)}@example.com`;
}

/** Mobile prefixes that libphonenumber accepts for Nepal (983, 987 and 989 are not allocated). */
const NEPAL_MOBILE_PREFIXES = ['980', '981', '982', '984', '985', '986', '988'] as const;

/** A valid, unused Nepali mobile number. */
export function uniquePhone(): { local: string; e164: string } {
  const prefix = NEPAL_MOBILE_PREFIXES[randomInt(0, NEPAL_MOBILE_PREFIXES.length)];
  const local = `${prefix}${String(randomInt(0, 10_000_000)).padStart(7, '0')}`;
  return { local, e164: `+977${local}` };
}

/**
 * A browser-like client: keeps cookies, sends the CSRF header on unsafe
 * requests, and comes from its own IP address.
 */
export class Client {
  private readonly cookies = new Map<string, string>();
  readonly ip = randomIp();

  constructor(private readonly app: INestApplication) {}

  cookie(name: string): string | undefined {
    return this.cookies.get(name);
  }

  private remember(res: request.Response): void {
    const header = res.headers['set-cookie'] as unknown;
    const list = Array.isArray(header) ? (header as string[]) : header ? [String(header)] : [];
    for (const raw of list) {
      const [pair, ...attrs] = raw.split(';');
      const [name, ...rest] = (pair ?? '').split('=');
      if (!name) continue;
      const value = rest.join('=');
      const expired = attrs.some((a) => /expires=thu, 01 jan 1970/i.test(a.trim()));
      if (expired || value === '') this.cookies.delete(name.trim());
      else this.cookies.set(name.trim(), value);
    }
  }

  async send(
    method: 'get' | 'post' | 'delete' | 'put' | 'patch',
    path: string,
    body?: object,
    options: { csrf?: boolean } = {},
  ): Promise<request.Response> {
    let req = request(this.app.getHttpServer())
      [method](`/api/v1${path}`)
      .set('x-forwarded-for', this.ip);
    if (this.cookies.size) {
      req = req.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    }
    const csrf = this.cookies.get(CSRF_COOKIE);
    if (method !== 'get' && csrf && options.csrf !== false) req = req.set(CSRF_HEADER, csrf);
    const res = body ? await req.send(body) : await req;
    this.remember(res);
    return res;
  }

  get(path: string) {
    return this.send('get', path);
  }
  /** A GET whose body is a file: returns the bytes as a Buffer in `body`. */
  async download(path: string): Promise<request.Response> {
    let req = request(this.app.getHttpServer())
      .get(`/api/v1${path}`)
      .set('x-forwarded-for', this.ip)
      .buffer(true)
      .parse((res, done) => {
        const chunks: Buffer[] = [];
        res.on('data', (c: Buffer) => chunks.push(c));
        res.on('end', () => done(null, Buffer.concat(chunks)));
      });
    if (this.cookies.size) {
      req = req.set('cookie', [...this.cookies].map(([k, v]) => `${k}=${v}`).join('; '));
    }
    return req;
  }
  post(path: string, body?: object, options?: { csrf?: boolean }) {
    return this.send('post', path, body ?? {}, options);
  }
  delete(path: string) {
    return this.send('delete', path);
  }
  put(path: string, body: object) {
    return this.send('put', path, body);
  }
  patch(path: string, body: object) {
    return this.send('patch', path, body);
  }
}

/** Registers, verifies by email and logs in. Returns the signed-in client. */
export async function signUpAndLogin(
  h: Harness,
  label: string,
  password = 'correct horse battery',
): Promise<{ client: Client; email: string; userId: string; password: string }> {
  const client = new Client(h.app);
  const email = uniqueEmail(label);
  await client
    .post('/auth/register', { fullName: `Test ${label}`, email, password })
    .then(expectStatus(202));
  await client
    .post('/auth/verification/confirm', { identifier: email, code: h.outbox.lastCode(email) })
    .then(expectStatus(204));
  const login = await client.post('/auth/login', { identifier: email, password });
  expectStatus(200)(login);
  const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
  return { client, email, userId: user.id, password };
}

export function expectStatus(status: number) {
  return (res: request.Response): request.Response => {
    if (res.status !== status) {
      throw new Error(`Expected ${status}, got ${res.status}: ${JSON.stringify(res.body)}`);
    }
    return res;
  };
}

/** Grants a platform role directly in the database (role grants have their own tests). */
export async function grantPlatformRole(
  h: Harness,
  userId: string,
  roleKey: string,
): Promise<void> {
  const role = await h.prisma.role.findFirstOrThrow({
    where: { scope: 'platform', key: roleKey, organizationId: null },
  });
  await h.prisma.platformUserRole.create({ data: { userId, roleId: role.id } });
}

/** Signs up a user with a platform role and two-factor sign-in on. */
export async function platformAdmin(h: Harness, roleKey: string) {
  const account = await signUpAndLogin(h, roleKey);
  await grantPlatformRole(h, account.userId, roleKey);
  const setup = await account.client.post('/me/mfa/totp').then(expectStatus(200));
  await account.client
    .post('/me/mfa/totp/confirm', { code: hotp(setup.body.data.secret, totpStep()) })
    .then(expectStatus(200));
  return account;
}

/** Uploads bytes through the signed-URL flow and returns the ready document. */
export async function uploadDocument(
  client: Client,
  input: {
    kind:
      | 'resume'
      | 'verification'
      | 'avatar'
      | 'cover'
      | 'post_image'
      | 'listing_image'
      | 'event_poster'
      | 'reel_video'
      | 'payment_proof';
    fileName: string;
    contentType: string;
    organizationId?: string;
  },
  bytes: Buffer = Buffer.from('%PDF-1.4 test document'),
): Promise<{ id: string }> {
  const created = await client
    .post('/documents/upload-url', { ...input, sizeBytes: bytes.length })
    .then(expectStatus(201));
  const { url, headers } = created.body.data.upload;
  const put = await fetch(url, { method: 'PUT', headers, body: bytes });
  if (!put.ok) throw new Error(`Storage upload failed: ${put.status} ${await put.text()}`);
  await client.post(`/documents/${created.body.data.document.id}/complete`).then(expectStatus(200));
  return { id: created.body.data.document.id };
}

/** Kathmandu Durbar Square, and a point in Balkot (Bhaktapur). */
export const PLACES = {
  basantapur: {
    lat: 27.7042,
    lng: 85.3067,
    source: 'manual',
    municipality: 'Kathmandu',
    district: 'Kathmandu',
    province: 'Bagmati',
  },
  balkot: {
    lat: 27.6727,
    lng: 85.3654,
    source: 'gps_consented',
    municipality: 'Suryabinayak',
    district: 'Bhaktapur',
    province: 'Bagmati',
  },
} as const;
