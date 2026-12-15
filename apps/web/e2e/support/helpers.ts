import { createHmac, randomUUID } from 'node:crypto';
import { createPrismaClient } from '@nearfeeds/database';
import { type APIRequestContext, expect, request } from '@playwright/test';

const MAILPIT = process.env['MAILPIT_URL'] ?? 'http://localhost:8025';
export const BASE_URL = 'http://localhost:3000';

export function uniqueEmail(label: string): string {
  return `e2e-${label}-${randomUUID().slice(0, 8)}@example.com`;
}

/** Reads the newest 6-digit code emailed to `to` from Mailpit. */
export async function emailedCode(to: string): Promise<string> {
  let code: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
        );
        const body = (await res.json()) as { messages: { Snippet: string }[] };
        code = body.messages[0]?.Snippet.match(/\b(\d{6})\b/)?.[1];
        return code;
      },
      { timeout: 10_000 },
    )
    .toBeTruthy();
  return code!;
}

/** Finds the first link matching `pattern` in the newest email to `to`. */
export async function emailedLink(to: string, pattern: RegExp): Promise<string> {
  let link: string | undefined;
  await expect
    .poll(
      async () => {
        const res = await fetch(
          `${MAILPIT}/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`,
        );
        const body = (await res.json()) as { messages: { ID: string }[] };
        const id = body.messages[0]?.ID;
        if (!id) return undefined;
        const message = (await (await fetch(`${MAILPIT}/api/v1/message/${id}`)).json()) as {
          Text: string;
        };
        link = message.Text.match(pattern)?.[0];
        return link;
      },
      { timeout: 10_000 },
    )
    .toBeTruthy();
  return link!;
}

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of input) {
    value = (value << 5) | alphabet.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** RFC 6238 code for a step offset from now (what an authenticator app shows). */
export function totp(secret: string, stepOffset = 0): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000) + stepOffset));
  const hmac = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = hmac[hmac.length - 1]! & 0xf;
  return ((hmac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).toString().padStart(6, '0');
}

/** An API client with its own cookie jar that sends the CSRF header like the web app. */
export class ApiSession {
  private constructor(readonly ctx: APIRequestContext) {}

  static async create(): Promise<ApiSession> {
    const ctx = await request.newContext({ baseURL: BASE_URL });
    await ctx.get('/api/v1/health/live');
    return new ApiSession(ctx);
  }

  private async csrf(): Promise<Record<string, string>> {
    const state = await this.ctx.storageState();
    const token = state.cookies.find((c) => c.name === 'nf_csrf')?.value;
    return token ? { 'x-csrf-token': token } : {};
  }

  async post(path: string, data: object = {}) {
    return this.ctx.post(`/api/v1${path}`, { data, headers: await this.csrf() });
  }

  async put(path: string, data: object = {}) {
    return this.ctx.put(`/api/v1${path}`, { data, headers: await this.csrf() });
  }

  async get(path: string) {
    return this.ctx.get(`/api/v1${path}`);
  }

  dispose() {
    return this.ctx.dispose();
  }
}

/** Registers, confirms by email and logs in through the API. */
export async function apiSignUp(label: string, password = 'e2e test password') {
  const session = await ApiSession.create();
  const email = uniqueEmail(label);
  expect(
    (await session.post('/auth/register', { fullName: `E2E ${label}`, email, password })).status(),
  ).toBe(202);
  const confirm = await session.post('/auth/verification/confirm', {
    identifier: email,
    code: await emailedCode(email),
  });
  expect(confirm.status()).toBe(204);
  expect((await session.post('/auth/login', { identifier: email, password })).status()).toBe(200);
  return { session, email, password };
}

/** Grants a platform role straight in the database (the admin UI arrives in M7). */
export async function grantPlatformRole(email: string, roleKey: string): Promise<void> {
  const url = process.env['DATABASE_URL'];
  if (!url) throw new Error('DATABASE_URL is required for e2e tests');
  const prisma = createPrismaClient({ connectionString: url });
  try {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } });
    const role = await prisma.role.findFirstOrThrow({
      where: { scope: 'platform', key: roleKey, organizationId: null },
    });
    await prisma.platformUserRole.create({ data: { userId: user.id, roleId: role.id } });
  } finally {
    await prisma.$disconnect();
  }
}

export async function userIdFor(email: string): Promise<string> {
  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    return (await prisma.user.findUniqueOrThrow({ where: { email } })).id;
  } finally {
    await prisma.$disconnect();
  }
}

/** An organization with a head office at Basantapur, marked verified so jobs go live at once. */
export async function verifiedEmployer(label = 'jobs-owner', verified = true) {
  const owner = await apiSignUp(label);
  const org = await owner.session.post('/orgs', {
    name: `Valley Accounts ${randomUUID().slice(0, 6)}`,
  });
  expect(org.status()).toBe(201);
  const orgId = ((await org.json()) as { data: { id: string } }).data.id;
  const branch = await owner.session.post(`/orgs/${orgId}/branches`, {
    name: 'Basantapur office',
    isHeadquarters: true,
    location: { lat: 27.7042, lng: 85.3067, source: 'manual' },
  });
  expect(branch.status()).toBe(201);
  const branchId = ((await branch.json()) as { data: { id: string } }).data.id;

  if (!verified) return { ...owner, orgId, branchId };
  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    await prisma.organization.update({
      where: { id: orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
  } finally {
    await prisma.$disconnect();
  }
  return { ...owner, orgId, branchId };
}

/** Posts and publishes a job through the API; returns its id. */
export async function publishJob(
  employer: { session: ApiSession; orgId: string; branchId: string },
  title: string,
) {
  const categories = (await (await employer.session.get('/taxonomy/job-categories')).json()) as {
    data: { id: string }[];
  };
  const job = await employer.session.post(`/orgs/${employer.orgId}/jobs`, {
    title,
    description: 'Handle the till, count cash at closing and help customers at the counter.',
    categoryId: categories.data[0]!.id,
    branchId: employer.branchId,
    employmentType: 'full_time',
    workMode: 'on_site',
  });
  expect(job.status()).toBe(201);
  const id = ((await job.json()) as { data: { id: string } }).data.id;
  const published = await employer.session.post(`/orgs/${employer.orgId}/jobs/${id}/actions`, {
    action: 'publish',
  });
  expect(published.status()).toBe(200);
  // Unverified employers' jobs wait for approval; publishJob returns either way.
  return id;
}

/** Switches a sector on or off straight in the database (tests restore it after). */
export async function setSectorActive(slug: string, isActive: boolean): Promise<void> {
  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    await prisma.sector.update({ where: { slug }, data: { isActive } });
  } finally {
    await prisma.$disconnect();
  }
}

/** The signed-in main menu: tabs on wide screens, behind the menu button on phones. */
export async function mainNav(page: import('@playwright/test').Page) {
  const button = page.getByRole('button', { name: 'Open menu' });
  if (await button.isVisible()) await button.click();
  return page.getByRole('navigation', { name: 'Main' });
}

/** Logs out from the header, or from the menu on phones. */
export async function logOut(page: import('@playwright/test').Page) {
  const button = page.getByRole('button', { name: 'Open menu' });
  if (await button.isVisible()) await button.click();
  await page.getByRole('button', { name: 'Log out' }).click();
}

/** Removes a sector an e2e test created, with its listings. */
export async function dropSector(slug: string): Promise<void> {
  const prisma = createPrismaClient({ connectionString: process.env['DATABASE_URL']! });
  try {
    await prisma.listing.deleteMany({ where: { sector: { slug } } });
    await prisma.sector.deleteMany({ where: { slug } });
  } finally {
    await prisma.$disconnect();
  }
}
