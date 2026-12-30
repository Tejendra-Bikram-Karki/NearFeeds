import { ERROR_CODES, SESSION_COOKIE } from '@nearfeeds/constants';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ProblemException } from '../src/common/problem-details';
import { hotp, totpStep } from '../src/identity/totp';
import { MailService } from '../src/infrastructure/messaging/mail.service';
import { SmsService } from '../src/infrastructure/messaging/sms.service';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  signUpAndLogin,
  uniqueEmail,
  uniquePhone,
} from './support/harness';

describe('sign-up, verification and login', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  it('AT-01: registers with email, blocks login until verified, then logs in', async () => {
    const client = new Client(h.app);
    const email = uniqueEmail('at01');
    const password = 'a long enough password';

    const reg = await client.post('/auth/register', { fullName: 'Asha Rai', email, password });
    expect(reg.status).toBe(202);
    expect(reg.body.data.channels).toEqual(['email']);

    const early = await client.post('/auth/login', { identifier: email, password });
    expect(early.status).toBe(403);
    expect(early.body.code).toBe('ACCOUNT_NOT_VERIFIED');

    const wrong = await client.post('/auth/verification/confirm', {
      identifier: email,
      code: '000000',
    });
    expect(wrong.status).toBe(400);
    expect(wrong.body.code).toBe('INVALID_CODE');

    await client
      .post('/auth/verification/confirm', { identifier: email, code: h.outbox.lastCode(email) })
      .then(expectStatus(204));

    const login = await client.post('/auth/login', { identifier: email.toUpperCase(), password });
    expect(login.status).toBe(200);
    expect(login.body.data.status).toBe('authenticated');
    expect(client.cookie(SESSION_COOKIE)).toBeTruthy();
    expect(String(login.headers['set-cookie'])).toMatch(/nf_session=.*HttpOnly/i);

    const me = await client.get('/me').then(expectStatus(200));
    expect(me.body.data.email).toBe(email);
    expect(me.body.data.status).toBe('active');
    expect(me.body.data.emailVerifiedAt).toBeTruthy();

    const user = await h.prisma.user.findUniqueOrThrow({
      where: { email },
      include: { credential: true, loginEvents: true },
    });
    expect(user.credential?.passwordHash).toMatch(/^\$argon2id\$/);
    expect(user.loginEvents.map((e) => e.outcome).sort()).toEqual(['not_verified', 'success']);
    const audit = await h.prisma.auditLog.findMany({ where: { targetId: user.id } });
    expect(audit.map((a) => a.action)).toEqual(
      expect.arrayContaining(['user.registered', 'user.email_verified']),
    );
  });

  it('keeps the account when the email fails, and sends a code as soon as email works', async () => {
    const client = new Client(h.app);
    const email = uniqueEmail('mail-down');
    const password = 'a long enough password';
    const mail = vi
      .spyOn(h.app.get(MailService), 'send')
      .mockRejectedValueOnce(new Error('SMTP is down'));
    const reg = await client
      .post('/auth/register', { fullName: 'Asha Rai', email, password })
      .then(expectStatus(202));
    expect(reg.body.data).toEqual({ channels: ['email'], delivered: false });
    mail.mockRestore();

    // The failed code does not start the one-minute wait.
    await client.post('/auth/verification/send', { identifier: email }).then(expectStatus(202));
    const code = h.outbox.lastCode(email);
    const soon = await client.post('/auth/verification/send', { identifier: email });
    expect(soon.status).toBe(429);
    expect(soon.body.detail).toMatch(/^We just sent a code\. You can ask for another in \d+ /);

    // Pasted with a space, the way many apps show it.
    await client
      .post('/auth/verification/confirm', {
        identifier: email,
        code: `${code.slice(0, 3)} ${code.slice(3)}`,
      })
      .then(expectStatus(204));
    await client.post('/auth/login', { identifier: email, password }).then(expectStatus(200));
  });

  it('emails a fresh code when an unconfirmed member logs in with the right password', async () => {
    const client = new Client(h.app);
    const email = uniqueEmail('late');
    const password = 'a long enough password';
    await client.post('/auth/register', { fullName: 'Asha Rai', email, password });
    const user = await h.prisma.user.findUniqueOrThrow({ where: { email } });
    // They come back a day later.
    await h.prisma.userVerification.updateMany({
      where: { userId: user.id },
      data: { createdAt: new Date(Date.now() - 86_400_000), expiresAt: new Date(0) },
    });
    const sent = () => h.outbox.messages.filter((m) => m.to === email).length;
    await client.post('/auth/login', { identifier: email, password: 'not the password' });
    expect(sent()).toBe(1);
    const login = await client.post('/auth/login', { identifier: email, password });
    expect(login.status).toBe(403);
    expect(login.body.detail).toContain('We sent you a 6-digit code');
    expect(sent()).toBe(2);
    await client
      .post('/auth/verification/confirm', { identifier: email, code: h.outbox.lastCode(email) })
      .then(expectStatus(204));
  });

  it('says plainly that phone sign-in is not available without an SMS provider', async () => {
    const client = new Client(h.app);
    expect((await client.get('/auth/options')).body.data).toEqual({ phoneCodes: true });
    const sms = h.app.get(SmsService);
    const problem = new Error('no provider');
    const before = { available: sms.available, assertAvailable: sms.assertAvailable };
    Object.assign(sms, {
      available: false,
      assertAvailable: () => {
        throw problem;
      },
    });
    try {
      expect((await client.get('/auth/options')).body.data).toEqual({ phoneCodes: false });
      const email = uniqueEmail('both');
      const phone = uniquePhone();
      const password = 'a long enough password';
      const reg = await client
        .post('/auth/register', { fullName: 'Asha Rai', email, phone: phone.e164, password })
        .then(expectStatus(202));
      expect(reg.body.data).toEqual({ channels: ['email'], delivered: true });
      const login = await client.post('/auth/login', { identifier: phone.e164, password });
      expect(login.status).toBe(403);
      expect(login.body.detail).toContain('Log in with your email address instead');
      // The same answer whether or not the number has an account.
      const known = await client.post('/auth/verification/send', { identifier: phone.e164 });
      const unknown = await client.post('/auth/verification/send', {
        identifier: uniquePhone().e164,
      });
      expect(known.status).toBe(unknown.status);
    } finally {
      Object.assign(sms, before);
    }
  });

  it('registers with a phone number in local format and logs in with it', async () => {
    const client = new Client(h.app);
    const phone = uniquePhone();
    const password = 'phone users need passwords too';
    const reg = await client.post('/auth/register', {
      fullName: 'Bikash Thapa',
      phone: phone.local,
      password,
    });
    expect(reg.status).toBe(202);
    expect(reg.body.data.channels).toEqual(['sms']);

    await client
      .post('/auth/verification/confirm', {
        identifier: phone.local,
        code: h.outbox.lastCode(phone.e164),
      })
      .then(expectStatus(204));
    const login = await client.post('/auth/login', { identifier: `+977-${phone.local}`, password });
    expect(login.status).toBe(200);
    const me = await client.get('/me').then(expectStatus(200));
    expect(me.body.data.phone).toBe(phone.e164);
  });

  it('refuses a duplicate registration and invalid input with field errors', async () => {
    const { email } = await signUpAndLogin(h, 'dup');
    const client = new Client(h.app);
    const dup = await client.post('/auth/register', {
      fullName: 'Someone Else',
      email,
      password: 'another long password',
    });
    expect(dup.status).toBe(409);
    expect(dup.body.code).toBe('ALREADY_REGISTERED');

    const bad = await client.post('/auth/register', { fullName: 'X', password: 'short' });
    expect(bad.status).toBe(422);
    expect(bad.body.code).toBe('VALIDATION_FAILED');
    expect(bad.body.errors.map((e: { path: string }) => e.path)).toEqual(
      expect.arrayContaining(['fullName', 'password']),
    );
  });

  it('gives the same answer for a wrong password and an unknown account', async () => {
    const { email } = await signUpAndLogin(h, 'wrongpw');
    const client = new Client(h.app);
    const wrong = await client.post('/auth/login', {
      identifier: email,
      password: 'not the password',
    });
    const unknown = await client.post('/auth/login', {
      identifier: uniqueEmail('nobody'),
      password: 'not the password',
    });
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(wrong.body.code).toBe('INVALID_CREDENTIALS');
    expect(wrong.body.detail).toBe(unknown.body.detail);
  });

  it('rate-limits repeated login attempts for one account', async () => {
    const { email } = await signUpAndLogin(h, 'ratelimit');
    const statuses: number[] = [];
    for (let i = 0; i < 9; i += 1) {
      const res = await new Client(h.app).post('/auth/login', {
        identifier: email,
        password: 'wrong guess',
      });
      statuses.push(res.status);
    }
    expect(statuses.slice(0, 8).every((s) => s === 401)).toBe(true);
    expect(statuses[8]).toBe(429);
  });

  it('requires the CSRF header for cookie-authenticated writes', async () => {
    const { client } = await signUpAndLogin(h, 'csrf');
    const res = await client.post('/auth/logout', {}, { csrf: false });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('CSRF_FAILED');
    await client.post('/auth/logout').then(expectStatus(204));
    const after = await client.get('/me');
    expect(after.status).toBe(401);
    expect(after.body.code).toBe('UNAUTHENTICATED');
  });

  it('resets a forgotten password and signs out every session', async () => {
    const { client, email } = await signUpAndLogin(h, 'reset');
    const other = new Client(h.app);
    await other.post('/auth/password/forgot', { identifier: email }).then(expectStatus(202));
    // Unknown accounts get the same answer.
    await other
      .post('/auth/password/forgot', { identifier: uniqueEmail('ghost') })
      .then(expectStatus(202));
    await other
      .post('/auth/password/reset', {
        identifier: email,
        code: h.outbox.lastCode(email),
        password: 'a brand new password',
      })
      .then(expectStatus(204));

    expect((await client.get('/me')).status).toBe(401);
    const old = await other.post('/auth/login', {
      identifier: email,
      password: 'correct horse battery',
    });
    expect(old.status).toBe(401);
    await other
      .post('/auth/login', { identifier: email, password: 'a brand new password' })
      .then(expectStatus(200));
  });

  it('says so when the reset code cannot be sent, and sends one once email works', async () => {
    const { email } = await signUpAndLogin(h, 'reset-outage');
    const client = new Client(h.app);
    const send = vi
      .spyOn(h.app.get(MailService), 'send')
      .mockRejectedValueOnce(
        new ProblemException(503, ERROR_CODES.SERVICE_UNAVAILABLE, 'We could not send the email.'),
      );
    const failed = await client.post('/auth/password/forgot', { identifier: email });
    send.mockRestore();
    expect(failed.status).toBe(503);
    expect(failed.body.detail).toBe('We could not send the email.');

    const before = h.outbox.messages.length;
    await client.post('/auth/password/forgot', { identifier: email }).then(expectStatus(202));
    expect(h.outbox.messages).toHaveLength(before + 1);
  });

  it('resets the password of an unconfirmed email and confirms it', async () => {
    const client = new Client(h.app);
    const email = uniqueEmail('reset-unverified');
    await client
      .post('/auth/register', { fullName: 'Bina Gurung', email, password: 'first password here' })
      .then(expectStatus(202));

    await client.post('/auth/password/forgot', { identifier: email }).then(expectStatus(202));
    const resetCode = h.outbox.lastCode(email);
    await client
      .post('/auth/password/reset', {
        identifier: email,
        code: resetCode,
        password: 'a brand new password',
      })
      .then(expectStatus(204));

    await client
      .post('/auth/login', { identifier: email, password: 'a brand new password' })
      .then(expectStatus(200));
    const me = await client.get('/me').then(expectStatus(200));
    expect(me.body.data.emailVerifiedAt).toBeTruthy();
    expect(me.body.data.status).toBe('active');
  });

  it('lists and revokes sessions and shows login history', async () => {
    const { client, email, password } = await signUpAndLogin(h, 'sessions');
    const laptop = new Client(h.app);
    await laptop.post('/auth/login', { identifier: email, password }).then(expectStatus(200));

    const list = await client.get('/me/sessions').then(expectStatus(200));
    expect(list.body.data).toHaveLength(2);
    const other = list.body.data.find((s: { current: boolean }) => !s.current);
    await client.delete(`/me/sessions/${other.id}`).then(expectStatus(204));
    expect((await laptop.get('/me')).status).toBe(401);

    const history = await client.get('/me/login-history').then(expectStatus(200));
    expect(
      history.body.data.filter((e: { outcome: string }) => e.outcome === 'success'),
    ).toHaveLength(2);
  });

  it('turns on two-factor sign-in and requires it at the next login', async () => {
    const { client, email, password } = await signUpAndLogin(h, 'mfa');
    const setup = await client.post('/me/mfa/totp').then(expectStatus(200));
    const secret: string = setup.body.data.secret;
    expect(setup.body.data.otpauthUri).toContain('otpauth://totp/');

    const confirm = await client
      .post('/me/mfa/totp/confirm', { code: hotp(secret, totpStep()) })
      .then(expectStatus(200));
    const recoveryCodes: string[] = confirm.body.data.recoveryCodes;
    expect(recoveryCodes).toHaveLength(10);

    const factor = await h.prisma.mfaFactor.findFirstOrThrow({ where: { user: { email } } });
    expect(factor.secretEncrypted).not.toContain(secret);

    const phone = new Client(h.app);
    const first = await phone.post('/auth/login', { identifier: email, password });
    expect(first.body.data).toEqual({ status: 'mfa_required' });
    const blocked = await phone.get('/me');
    expect(blocked.status).toBe(401);
    expect(blocked.body.code).toBe('MFA_REQUIRED');

    // The code already used to confirm setup cannot be replayed.
    const replay = await phone.post('/auth/mfa/verify', { code: hotp(secret, totpStep()) });
    expect(replay.status).toBe(400);

    const ok = await phone
      .post('/auth/mfa/verify', { code: hotp(secret, totpStep() + 1n) })
      .then(expectStatus(200));
    expect(ok.body.data.status).toBe('authenticated');
    await phone.get('/me').then(expectStatus(200));

    // A recovery code works once.
    const tablet = new Client(h.app);
    await tablet.post('/auth/login', { identifier: email, password }).then(expectStatus(200));
    await tablet.post('/auth/mfa/verify', { code: recoveryCodes[0] }).then(expectStatus(200));
    const again = new Client(h.app);
    await again.post('/auth/login', { identifier: email, password });
    expect((await again.post('/auth/mfa/verify', { code: recoveryCodes[0] })).status).toBe(400);
  });
});
