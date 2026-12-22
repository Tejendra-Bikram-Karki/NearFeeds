import { randomUUID } from 'node:crypto';
import { BILLING_SETTINGS } from '@nearfeeds/constants';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { SettingsService } from '../src/platform/settings.service';
import {
  Client,
  createHarness,
  expectStatus,
  type Harness,
  PLACES,
  platformAdmin,
  signUpAndLogin,
  uploadDocument,
} from './support/harness';

/**
 * Charging, checkout, wallet, bank transfers, refunds, admin moderation and
 * reports. Test files share one database, so charging is switched on only
 * inside this test's app (the settings are stubbed), never in the database.
 */
describe('billing, admin moderation and reports', () => {
  let h: Harness;
  let categoryId: string;
  let admin: Awaited<ReturnType<typeof platformAdmin>>;
  const overrides = new Map<string, unknown>();

  beforeAll(async () => {
    h = await createHarness();
    const settings = h.app.get(SettingsService);
    const real = settings.get.bind(settings);
    vi.spyOn(settings, 'get').mockImplementation(<T>(key: string, fallback: T) =>
      overrides.has(key) ? Promise.resolve(overrides.get(key) as T) : real(key, fallback),
    );
    const categories = await new Client(h.app)
      .get('/taxonomy/job-categories')
      .then(expectStatus(200));
    categoryId = categories.body.data[0].id;
    admin = await platformAdmin(h, 'super_admin');
  });

  afterAll(async () => {
    await h.close();
  });

  const charging = (on: boolean) => {
    for (const key of [
      BILLING_SETTINGS.CHARGING_ENABLED,
      BILLING_SETTINGS.PAYMENT_COLLECTION_ENABLED,
      BILLING_SETTINGS.REQUIRE_JOB_POST,
      BILLING_SETTINGS.PREMIUM_ENABLED,
    ]) {
      overrides.set(key, on);
    }
  };

  async function employer(label: string) {
    const owner = await signUpAndLogin(h, label);
    const org = await owner.client
      .post('/orgs', { name: `Billing ${label} ${randomUUID().slice(0, 6)}` })
      .then(expectStatus(201));
    const branch = await owner.client
      .post(`/orgs/${org.body.data.id}/branches`, {
        name: 'Head office',
        isHeadquarters: true,
        location: PLACES.basantapur,
      })
      .then(expectStatus(201));
    return { ...owner, orgId: org.body.data.id as string, branchId: branch.body.data.id as string };
  }

  async function draftJob(e: Awaited<ReturnType<typeof employer>>, tag: string) {
    const res = await e.client
      .post(`/orgs/${e.orgId}/jobs`, {
        title: `Cashier ${tag}`,
        description: 'Serve customers at the counter, handle cash and keep the shop tidy.',
        categoryId,
        branchId: e.branchId,
        employmentType: 'full_time',
        workMode: 'on_site',
      })
      .then(expectStatus(201));
    return res.body.data.id as string;
  }

  it('keeps everything free until charging is switched on', async () => {
    charging(false);
    const config = await new Client(h.app).get('/billing/config').then(expectStatus(200));
    expect(config.body.data.paymentsOpen).toBe(false);
    const platform = await new Client(h.app).get('/platform/config').then(expectStatus(200));
    expect(platform.body.data.payments).toBe(false);

    const e = await employer('free');
    const jobId = await draftJob(e, 'free');
    const published = await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(published.body.data.status).toBe('pending_approval');

    const packages = await new Client(h.app).get('/billing/packages').then(expectStatus(200));
    const single = packages.body.data.find((p: { code: string }) => p.code === 'job-post-single');
    const refused = await e.client.post(`/orgs/${e.orgId}/billing/checkout`, {
      packageId: single.id,
      organizationId: e.orgId,
      idempotencyKey: randomUUID(),
    });
    expect(refused.status).toBe(409);
  });

  it('needs a typed confirmation and an authenticator code to switch charging on', async () => {
    const without = await admin.client.patch(
      `/admin/settings/${BILLING_SETTINGS.CHARGING_ENABLED}`,
      { value: true },
    );
    expect(without.status).toBe(422);
    const wrongCode = await admin.client.patch(
      `/admin/settings/${BILLING_SETTINGS.CHARGING_ENABLED}`,
      { value: true, confirm: 'CHARGE', mfaCode: '000000' },
    );
    expect(wrongCode.status).toBe(422);
    const setting = await h.prisma.systemSetting.findUniqueOrThrow({
      where: { key: BILLING_SETTINGS.CHARGING_ENABLED },
    });
    expect(setting.value).toBe(false);
  });

  it('sends a job to checkout, pays from the wallet once, and releases the job', async () => {
    charging(true);
    const e = await employer('wallet');
    const jobId = await draftJob(e, 'wallet');
    const held = await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    expect(held.body.data.status).toBe('awaiting_payment');

    const packages = await new Client(h.app).get('/billing/packages').then(expectStatus(200));
    const single = packages.body.data.find((p: { code: string }) => p.code === 'job-post-single');
    const body = {
      packageId: single.id,
      organizationId: e.orgId,
      targetType: 'listing',
      targetId: jobId,
      idempotencyKey: randomUUID(),
    };
    const order = await e.client
      .post(`/orgs/${e.orgId}/billing/checkout`, body)
      .then(expectStatus(201));
    // The same key never makes a second order.
    const again = await e.client
      .post(`/orgs/${e.orgId}/billing/checkout`, body)
      .then(expectStatus(201));
    expect(again.body.data.id).toBe(order.body.data.id);
    expect(order.body.data.totalMinor).toBe(single.priceMinor);

    // An empty wallet cannot pay.
    const broke = await e.client.post(`/orgs/${e.orgId}/billing/orders/${order.body.data.id}/pay`, {
      method: 'wallet',
    });
    expect(broke.status).toBeGreaterThanOrEqual(400);

    await admin.client
      .post(`/admin/billing/organizations/${e.orgId}/wallet`, {
        deltaMinor: 100_000,
        note: 'Launch credit',
      })
      .then(expectStatus(200));
    const paid = await e.client
      .post(`/orgs/${e.orgId}/billing/orders/${order.body.data.id}/pay`, { method: 'wallet' })
      .then(expectStatus(200));
    expect(paid.body.data.next.type).toBe('done');
    expect(paid.body.data.order.status).toBe('paid');

    const job = await e.client.get(`/orgs/${e.orgId}/jobs/${jobId}`).then(expectStatus(200));
    expect(job.body.data.status).toBe('pending_approval');
    expect(job.body.data.paidAt).toBeTruthy();

    const summary = await e.client.get(`/orgs/${e.orgId}/billing`).then(expectStatus(200));
    expect(summary.body.data.wallet.balanceMinor).toBe(100_000 - single.priceMinor);

    // The ledger cannot be rewritten.
    await expect(
      h.prisma.ledgerEntry.updateMany({
        where: { orderId: order.body.data.id },
        data: { amountMinor: 1 },
      }),
    ).rejects.toThrow();
  });

  it('takes a bank transfer, lets finance approve it, boosts the job and refunds to the wallet', async () => {
    charging(true);
    const e = await employer('bank');
    await h.prisma.organization.update({
      where: { id: e.orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    overrides.set(BILLING_SETTINGS.REQUIRE_JOB_POST, false);
    const jobId = await draftJob(e, 'bank');
    await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    const packages = await new Client(h.app).get('/billing/packages').then(expectStatus(200));
    const premium = packages.body.data.find((p: { code: string }) => p.code === 'premium-job-7');
    const order = await e.client
      .post(`/orgs/${e.orgId}/billing/checkout`, {
        packageId: premium.id,
        organizationId: e.orgId,
        targetType: 'listing',
        targetId: jobId,
        idempotencyKey: randomUUID(),
      })
      .then(expectStatus(201));
    const orderId = order.body.data.id as string;

    await admin.client
      .patch('/admin/billing/gateways/bank_transfer', {
        enabled: true,
        publicConfig: {
          bankName: 'Test Bank',
          accountName: 'NearFeeds',
          accountNumber: '0011',
          requireReceipt: 'yes',
        },
      })
      .then(expectStatus(200));
    const details = await e.client
      .post(`/orgs/${e.orgId}/billing/orders/${orderId}/pay`, { method: 'bank_transfer' })
      .then(expectStatus(200));
    expect(details.body.data.next.type).toBe('bank_details');
    expect(details.body.data.next.receiptRequired).toBe(true);
    const ref = `NIBL-${randomUUID().slice(0, 8)}`;
    const noReceipt = await e.client.post(`/orgs/${e.orgId}/billing/orders/${orderId}/pay`, {
      method: 'bank_transfer',
      payerReference: ref,
    });
    expect(noReceipt.status).toBe(400);
    const receipt = await uploadDocument(e.client, {
      kind: 'payment_proof',
      fileName: 'deposit-slip.pdf',
      contentType: 'application/pdf',
    });
    const sent = await e.client
      .post(`/orgs/${e.orgId}/billing/orders/${orderId}/pay`, {
        method: 'bank_transfer',
        payerReference: ref,
        proofDocumentId: receipt.id,
      })
      .then(expectStatus(200));
    expect(sent.body.data.order.status).toBe('awaiting_verification');
    expect(sent.body.data.order.proofDocumentId).toBe(receipt.id);
    // Finance can open the receipt; another member cannot.
    await admin.client.get(`/documents/${receipt.id}/download-url`).then(expectStatus(200));
    const stranger = await signUpAndLogin(h, 'stranger');
    expect((await stranger.client.get(`/documents/${receipt.id}/download-url`)).status).toBe(404);

    const queue = await admin.client
      .get('/admin/billing/orders?status=awaiting_verification')
      .then(expectStatus(200));
    expect(queue.body.data.some((o: { id: string }) => o.id === orderId)).toBe(true);
    await admin.client
      .post(`/admin/billing/orders/${orderId}/decision`, { decision: 'approve' })
      .then(expectStatus(200));

    const boosted = await h.prisma.listing.findUniqueOrThrow({ where: { id: jobId } });
    expect(boosted.promotionTier).toBe('premium');
    expect(boosted.promotedUntil!.getTime()).toBeGreaterThan(Date.now() + 6 * 86_400_000);

    await admin.client
      .post(`/admin/billing/orders/${orderId}/refund`, { to: 'wallet', note: 'Goodwill' })
      .then(expectStatus(200));
    const refunded = await admin.client
      .get(`/admin/billing/orders/${orderId}`)
      .then(expectStatus(200));
    expect(refunded.body.data.status).toBe('refunded');
    const summary = await e.client.get(`/orgs/${e.orgId}/billing`).then(expectStatus(200));
    expect(summary.body.data.wallet.balanceMinor).toBe(order.body.data.totalMinor);
    overrides.set(BILLING_SETTINGS.REQUIRE_JOB_POST, true);
  });

  it('lets moderators take down, republish, remove and restore a job', async () => {
    charging(false);
    const e = await employer('moderated');
    await h.prisma.organization.update({
      where: { id: e.orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    const jobId = await draftJob(e, 'moderated');
    await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));
    const act = (action: string, extra: object = {}) =>
      admin.client.post(`/admin/content/item/${jobId}/action`, { action, ...extra });

    expect((await act('take_down')).status).toBe(422);
    const down = await act('take_down', { reason: 'Salary is missing' }).then(expectStatus(200));
    expect(down.body.data.status).toBe('rejected');
    const back = await act('republish').then(expectStatus(200));
    expect(back.body.data.displayStatus).toBe('published');
    await act('remove', { reason: 'Duplicate of another post' }).then(expectStatus(200));
    const edit = await e.client.put(`/orgs/${e.orgId}/jobs/${jobId}`, {
      title: 'Sneaky edit',
    });
    expect(edit.status).toBeGreaterThanOrEqual(400);
    const restored = await act('restore').then(expectStatus(200));
    expect(restored.body.data.status).toBe('published');

    const list = await admin.client
      .get(`/admin/content/job?status=published&q=${encodeURIComponent('Cashier moderated')}`)
      .then(expectStatus(200));
    expect(list.body.data.some((j: { id: string }) => j.id === jobId)).toBe(true);
    const detail = await admin.client.get(`/admin/content/item/${jobId}`).then(expectStatus(200));
    expect(detail.body.data.history.length).toBeGreaterThanOrEqual(4);
  });

  it('pauses a job after three reports and applies the moderator’s decision', async () => {
    charging(false);
    const e = await employer('reported');
    await h.prisma.organization.update({
      where: { id: e.orgId },
      data: { verification: 'verified', verifiedAt: new Date() },
    });
    const jobId = await draftJob(e, 'reported');
    await e.client
      .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
      .then(expectStatus(200));

    for (const n of [1, 2, 3]) {
      const reporter = await signUpAndLogin(h, `reporter${n}`);
      await reporter.client
        .post('/reports', {
          targetType: 'job',
          targetId: jobId,
          reason: 'scam',
          details: 'Asks for a deposit',
        })
        .then(expectStatus(201));
    }
    const paused = await h.prisma.listing.findUniqueOrThrow({ where: { id: jobId } });
    expect(paused.status).not.toBe('published');

    const missingCriteria = await admin.client.post('/admin/reports/decision', {
      targetType: 'job',
      targetId: jobId,
      decision: 'accept',
      action: 'remove',
      note: 'Asks applicants for money',
    });
    expect(missingCriteria.status).toBe(422);
    await admin.client
      .post('/admin/reports/decision', {
        targetType: 'job',
        targetId: jobId,
        decision: 'accept',
        action: 'remove',
        criteria: ['asks_fee_from_applicant'],
        note: 'Asks applicants for money',
      })
      .then(expectStatus(200));
    const removed = await h.prisma.listing.findUniqueOrThrow({ where: { id: jobId } });
    expect(removed.status).toBe('removed');
    const open = await h.prisma.contentReport.count({
      where: { targetId: jobId, status: 'open' },
    });
    expect(open).toBe(0);
  });

  it('lets a super admin make a custom role and give it by email', async () => {
    const key = `finance_helper_${randomUUID().slice(0, 6)}`;
    await admin.client
      .post('/admin/roles', {
        key,
        name: 'Finance helper',
        description: 'Checks bank transfers',
        permissions: ['platform.billing.read', 'platform.orders.verify'],
      })
      .then(expectStatus(201));
    const helper = await signUpAndLogin(h, 'helper');
    await admin.client
      .post('/admin/staff', { email: helper.email, roleKey: key })
      .then(expectStatus(200));
    const staff = await admin.client.get('/admin/staff').then(expectStatus(200));
    expect(
      staff.body.data.some(
        (s: { id: string; roles: { key: string }[] }) =>
          s.id === helper.userId && s.roles.some((r) => r.key === key),
      ),
    ).toBe(true);
    // A role with people in it cannot be deleted.
    expect((await admin.client.delete(`/admin/roles/${key}`)).status).toBe(409);
  });

  it('lets a sector stay free while charging is on', async () => {
    charging(true);
    overrides.set(BILLING_SETTINGS.SECTOR_RULES, { jobs: 'free' });
    try {
      const e = await employer('sector');
      const jobId = await draftJob(e, 'sector');
      const published = await e.client
        .post(`/orgs/${e.orgId}/jobs/${jobId}/actions`, { action: 'publish' })
        .then(expectStatus(200));
      expect(published.body.data.status).toBe('pending_approval');

      // Sector rules reach kinds without a listing: events pay or not by the Events sector.
      overrides.set(BILLING_SETTINGS.REQUIRE_EVENT_HOSTING, true);
      overrides.set(BILLING_SETTINGS.SECTOR_RULES, { jobs: 'free', events: 'free' });
      const config = await new Client(h.app).get('/billing/config').then(expectStatus(200));
      expect(config.body.data.required.event_hosting).toBe(false);
      const platform = await new Client(h.app).get('/platform/config').then(expectStatus(200));
      expect(platform.body.data.payments).toBe(true);
    } finally {
      overrides.delete(BILLING_SETTINGS.SECTOR_RULES);
      overrides.delete(BILLING_SETTINGS.REQUIRE_EVENT_HOSTING);
    }
  });

  it('prices an order in the payer currency and re-prices it for the wallet', async () => {
    charging(true);
    overrides.set(BILLING_SETTINGS.FX_ENABLED, true);
    overrides.set(BILLING_SETTINGS.FX_RATES, {
      base: 'USD',
      rates: { NPR: 125, EUR: 0.9 },
      fetchedAt: new Date().toISOString(),
      source: 'test',
    });
    try {
      const rates = await new Client(h.app).get('/billing/fx').then(expectStatus(200));
      expect(rates.body.data.rates.NPR).toBe(125);

      const e = await employer('fx');
      const packages = await new Client(h.app).get('/billing/packages').then(expectStatus(200));
      const single = packages.body.data.find((p: { code: string }) => p.code === 'job-post-single');
      const order = await e.client
        .post(`/orgs/${e.orgId}/billing/checkout`, {
          packageId: single.id,
          organizationId: e.orgId,
          currency: 'USD',
          idempotencyKey: randomUUID(),
        })
        .then(expectStatus(201));
      expect(order.body.data.currency).toBe('USD');
      expect(order.body.data.baseCurrency).toBe('NPR');
      expect(order.body.data.subtotalMinor).toBe(Math.round(single.priceMinor / 125));

      await admin.client
        .post(`/admin/billing/organizations/${e.orgId}/wallet`, {
          deltaMinor: single.priceMinor * 2,
          note: 'Test balance',
        })
        .then(expectStatus(200));
      const paid = await e.client
        .post(`/orgs/${e.orgId}/billing/orders/${order.body.data.id}/pay`, { method: 'wallet' })
        .then(expectStatus(200));
      expect(paid.body.data.order.status).toBe('paid');
      expect(paid.body.data.order.currency).toBe('NPR');
      expect(paid.body.data.order.subtotalMinor).toBe(single.priceMinor);
      expect(paid.body.data.order.baseCurrency).toBeNull();
    } finally {
      overrides.delete(BILLING_SETTINGS.FX_RATES);
    }
  });
});
