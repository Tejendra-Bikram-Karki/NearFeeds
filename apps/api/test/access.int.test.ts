import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { hotp, totpStep } from '../src/identity/totp';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  signUpAndLogin,
} from './support/harness';

describe('roles, permissions and audit', () => {
  let h: Harness;

  beforeAll(async () => {
    h = await createHarness();
  });

  afterAll(async () => {
    await h.close();
  });

  async function grant(userId: string, roleKey: string): Promise<void> {
    const role = await h.prisma.role.findFirstOrThrow({
      where: { scope: 'platform', key: roleKey, organizationId: null },
    });
    await h.prisma.platformUserRole.create({ data: { userId, roleId: role.id } });
  }

  /** Signs up a platform admin with two-factor sign-in on. */
  async function admin(roleKey: string) {
    const account = await signUpAndLogin(h, roleKey);
    await grant(account.userId, roleKey);
    const setup = await account.client.post('/me/mfa/totp').then(expectStatus(200));
    await account.client
      .post('/me/mfa/totp/confirm', { code: hotp(setup.body.data.secret, totpStep()) })
      .then(expectStatus(200));
    return account;
  }

  it('denies admin routes to users without the permission', async () => {
    const { client } = await signUpAndLogin(h, 'plain');
    const res = await client.get('/admin/users');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('FORBIDDEN');
    expect((await new Client(h.app).get('/admin/users')).status).toBe(401);
  });

  it('requires two-factor sign-in before a platform role can be used', async () => {
    const account = await signUpAndLogin(h, 'nomfa');
    await grant(account.userId, 'support_agent');
    const res = await account.client.get('/admin/users');
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('MFA_SETUP_REQUIRED');
    const me = await account.client.get('/me').then(expectStatus(200));
    expect(me.body.data.platformRoles).toEqual(['support_agent']);
  });

  it('AT-17: disabling a user ends their sessions at once, blocks login and is audited', async () => {
    const { client: adminClient, userId: adminId } = await admin('platform_admin');
    const target = await signUpAndLogin(h, 'target');
    await target.client.get('/me').then(expectStatus(200));

    const list = await adminClient.get(`/admin/users?q=${encodeURIComponent(target.email)}`);
    expect(list.status).toBe(200);
    expect(list.body.data.map((u: { id: string }) => u.id)).toEqual([target.userId]);

    const res = await adminClient
      .post(`/admin/users/${target.userId}/disable`, { reason: 'Fake job postings' })
      .then(expectStatus(200));
    expect(res.body.data.status).toBe('disabled');
    expect(res.body.data.activeSessions).toBe(0);

    expect((await target.client.get('/me')).status).toBe(401);
    const login = await new Client(h.app).post('/auth/login', {
      identifier: target.email,
      password: target.password,
    });
    expect(login.status).toBe(403);
    expect(login.body.code).toBe('ACCOUNT_DISABLED');

    const audit = await h.prisma.auditLog.findFirstOrThrow({
      where: { action: 'admin.user_disabled', targetId: target.userId },
    });
    expect(audit.actorUserId).toBe(adminId);
    expect(audit.metadata).toMatchObject({ reason: 'Fake job postings', sessionsRevoked: 1 });
    expect(audit.requestId).toBeTruthy();

    await adminClient.post(`/admin/users/${target.userId}/enable`).then(expectStatus(200));
    await new Client(h.app)
      .post('/auth/login', { identifier: target.email, password: target.password })
      .then(expectStatus(200));
  });

  it('lets only role assigners grant roles, and needs a password for Super Admin', async () => {
    const platformAdmin = await admin('platform_admin');
    const superAdmin = await admin('super_admin');
    const target = await signUpAndLogin(h, 'promote');

    const denied = await platformAdmin.client.post(`/admin/users/${target.userId}/roles`, {
      roleKey: 'analyst',
    });
    expect(denied.status).toBe(403);

    const granted = await superAdmin.client
      .post(`/admin/users/${target.userId}/roles`, { roleKey: 'analyst' })
      .then(expectStatus(200));
    expect(granted.body.data.platformRoles).toEqual(['analyst']);

    const noPassword = await superAdmin.client.post(`/admin/users/${target.userId}/roles`, {
      roleKey: 'super_admin',
    });
    expect(noPassword.status).toBe(422);
    const wrongPassword = await superAdmin.client.post(`/admin/users/${target.userId}/roles`, {
      roleKey: 'super_admin',
      confirmPassword: 'not my password',
    });
    expect(wrongPassword.status).toBe(403);

    await superAdmin.client
      .delete(`/admin/users/${target.userId}/roles/analyst`)
      .then(expectStatus(200));

    const audit = await superAdmin.client
      .get(`/admin/audit-logs?targetId=${target.userId}`)
      .then(expectStatus(200));
    expect(audit.body.data.map((a: { action: string }) => a.action)).toEqual(
      expect.arrayContaining(['admin.role_granted', 'admin.role_revoked', 'user.registered']),
    );

    // Platform Admin can read the audit log (matrix: Read).
    const readable = await platformAdmin.client.get(`/admin/audit-logs?targetId=${target.userId}`);
    expect(readable.status).toBe(200);
  });

  it('keeps an admin out of admin routes until the session passes two-factor sign-in', async () => {
    const account = await admin('operations_manager');
    const fresh = new Client(h.app);
    const login = await fresh
      .post('/auth/login', { identifier: account.email, password: account.password })
      .then(expectStatus(200));
    expect(login.body.data.status).toBe('mfa_required');
    const res = await fresh.get('/admin/users');
    expect(res.status).toBe(401);
    expect(res.body.code).toBe('MFA_REQUIRED');
  });
});
