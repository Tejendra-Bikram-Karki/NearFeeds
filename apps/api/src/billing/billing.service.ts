import { hkdfSync } from 'node:crypto';
import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import {
  AUDIT_ACTIONS,
  BILLING_RULES,
  BILLING_SETTINGS,
  ERROR_CODES,
  type GatedKind,
  GATED_KINDS,
  NOTIFICATION_TYPES as N,
  PAYMENT_METHODS,
  type PaymentMethod,
  PRODUCT_KIND_LABELS,
  type ProductKind,
  formatMinor,
  taxOn,
} from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import type {
  BillingPackageInput,
  CheckoutInput,
  PayOrderInput,
  billingPackageUpdateSchema,
  creditGrantSchema,
  paymentGatewaySchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { decrypt, encrypt } from '../common/crypto';
import { badRequest, conflict, forbidden, notFound } from '../common/errors';
import { ProblemException } from '../common/problem-details';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { PRISMA } from '../infrastructure/database.module';
import { NotificationsService } from '../notifications/notifications.service';
import { SettingsService } from '../platform/settings.service';
import {
  ESEWA_SANDBOX,
  esewaAmountMatches,
  esewaForm,
  esewaReadCallback,
  esewaStatus,
} from './gateways/esewa';
import { khaltiInitiate, khaltiLookup } from './gateways/khalti';
import {
  stripeCreateSession,
  stripeGetSession,
  stripeRefund,
  stripeVerifyWebhook,
} from './gateways/stripe';
import { releasePaidEvent } from '../events/event-release';
import { PromotionService } from './promotion.service';

type Tx = Prisma.TransactionClient;
type OrderRow = Prisma.OrderGetPayload<object>;

/** Gateways that only take Nepali rupees. */
const NPR_ONLY = new Set<PaymentMethod>(['esewa', 'khalti']);

export interface GatewayConfig {
  method: PaymentMethod;
  enabled: boolean;
  mode: 'test' | 'live';
  displayName: string;
  instructions: string | null;
  publicConfig: Record<string, string>;
  secrets: Record<string, string>;
}

/** What the browser does next to pay. */
export type NextStep =
  | { type: 'done' }
  | { type: 'redirect'; url: string }
  | { type: 'form'; url: string; fields: Record<string, string> }
  | { type: 'bank_details'; details: Record<string, string>; instructions: string | null };

const ORDER_SELECT = {
  id: true,
  number: true,
  userId: true,
  organizationId: true,
  packageId: true,
  kind: true,
  title: true,
  quantity: true,
  subtotalMinor: true,
  taxMinor: true,
  totalMinor: true,
  currency: true,
  status: true,
  method: true,
  targetType: true,
  targetId: true,
  gatewayRef: true,
  payerReference: true,
  proofDocumentId: true,
  note: true,
  failureReason: true,
  paidAt: true,
  fulfilledAt: true,
  refundedAt: true,
  expiresAt: true,
  createdAt: true,
  updatedAt: true,
} as const;

/**
 * Whose orders: an organization's, or one person's own (event hosting fees,
 * paid by people who host without an organization).
 */
export type OrderScope = { orgId: string } | { userId: string };

const scopeWhere = (scope: OrderScope): Prisma.OrderWhereInput =>
  'orgId' in scope
    ? { organizationId: scope.orgId }
    : { userId: scope.userId, organizationId: null };

const scopeOrg = (scope: OrderScope): string | null => ('orgId' in scope ? scope.orgId : null);

/** An order as the API returns it (BigInt number as text). */
export function shapeOrder<T extends { number: bigint }>(o: T) {
  return { ...o, number: `NF-${o.number.toString().padStart(6, '0')}` };
}

/**
 * Packages, payment methods, checkout, wallets and credits. Every payment is
 * confirmed with the provider on the server before anything is fulfilled, and
 * fulfilment runs once per order (a conditional status change claims it).
 */
@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  private readonly key: Buffer;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) private readonly config: ApiEnv,
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly promotion: PromotionService,
  ) {
    // A key just for payment secrets, derived from the server's secret key.
    this.key = Buffer.from(
      hkdfSync(
        'sha256',
        Buffer.from(config.MFA_ENCRYPTION_KEY, 'base64'),
        '',
        'nearfeeds:billing',
        32,
      ),
    );
  }

  // --- Configuration ----------------------------------------------------------

  private async gateways(): Promise<GatewayConfig[]> {
    const rows = await this.prisma.paymentGateway.findMany({ orderBy: { sortOrder: 'asc' } });
    return rows
      .filter((r) => (PAYMENT_METHODS as readonly string[]).includes(r.method))
      .map((r) => {
        let secrets: Record<string, string> = {};
        if (r.secretsEnc) {
          try {
            secrets = JSON.parse(decrypt(r.secretsEnc, this.key)) as Record<string, string>;
          } catch {
            this.logger.error({ method: r.method }, 'Payment secrets could not be decrypted');
          }
        }
        return {
          method: r.method as PaymentMethod,
          enabled: r.enabled,
          mode: r.mode === 'live' ? 'live' : 'test',
          displayName: r.displayName,
          instructions: r.instructions,
          publicConfig: (r.publicConfig ?? {}) as Record<string, string>,
          secrets,
        };
      });
  }

  /** Whether a method has what it needs to take money. */
  static ready(g: GatewayConfig): boolean {
    switch (g.method) {
      case 'wallet':
        return true;
      case 'esewa':
        return (
          g.mode === 'test' || Boolean(g.secrets['secretKey'] && g.publicConfig['productCode'])
        );
      case 'khalti':
      case 'stripe':
        return Boolean(g.secrets['secretKey']);
      case 'bank_transfer':
        return Boolean(g.publicConfig['accountNumber'] || g.instructions);
    }
  }

  private esewaCreds(g: GatewayConfig) {
    const secretKey = g.secrets['secretKey'] || (g.mode === 'test' ? ESEWA_SANDBOX.secretKey : '');
    const productCode =
      g.publicConfig['productCode'] || (g.mode === 'test' ? ESEWA_SANDBOX.productCode : '');
    return { secretKey, productCode };
  }

  /** What the pricing and checkout pages need: switches, tax and usable methods. */
  async publicConfig() {
    const [paymentsOpen, premiumEnabled, taxPercent, taxLabel, gateways] = await Promise.all([
      this.settings.paymentsOpen(),
      this.settings.premiumEnabled(),
      this.settings.number(BILLING_SETTINGS.TAX_PERCENT),
      this.settings.get<string>(BILLING_SETTINGS.TAX_LABEL, 'Tax'),
      this.gateways(),
    ]);
    const required = Object.fromEntries(
      await Promise.all(GATED_KINDS.map(async (k) => [k, await this.settings.paymentRequired(k)])),
    ) as Record<GatedKind, boolean>;
    return {
      paymentsOpen,
      premiumEnabled,
      required,
      taxPercent,
      taxLabel,
      methods: gateways
        .filter((g) => g.enabled && BillingService.ready(g))
        .map((g) => ({
          method: g.method,
          displayName: g.displayName,
          instructions: g.instructions,
          mode: g.mode,
          currencies: NPR_ONLY.has(g.method) ? ['NPR'] : null,
        })),
    };
  }

  listPackages(includeInactive: boolean) {
    return this.prisma.billingPackage.findMany({
      where: includeInactive ? {} : { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
    });
  }

  // --- Credits and the publishing gate ----------------------------------------

  /** Usable credits of a kind (not expired, some left). */
  private creditWhere(orgId: string, kind: ProductKind): Prisma.BillingCreditWhereInput {
    return {
      organizationId: orgId,
      kind,
      remaining: { gt: 0 },
      OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
    };
  }

  /** Takes one credit, soonest to expire first. Returns it, or null when there is none. */
  async useCredit(tx: Tx, orgId: string, kind: ProductKind) {
    const credits = await tx.billingCredit.findMany({
      where: this.creditWhere(orgId, kind),
      orderBy: [{ expiresAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'asc' }],
      take: 5,
    });
    for (const c of credits) {
      const taken = await tx.billingCredit.updateMany({
        where: { id: c.id, remaining: { gt: 0 } },
        data: { remaining: { decrement: 1 } },
      });
      if (taken.count === 1) return c;
    }
    return null;
  }

  /**
   * Whether a job or listing may go ahead with publishing. Free when payment is
   * not required or it was already paid for and not used up; otherwise a credit
   * is used, or the caller parks it as awaiting payment.
   */
  async publishGate(
    tx: Tx,
    orgId: string,
    listing: { id: string; paidAt: Date | null; publishedAt: Date | null },
    kind: 'job_post' | 'listing_post',
  ): Promise<'free' | 'covered' | 'payment_required'> {
    if (!(await this.settings.paymentRequired(kind))) return 'free';
    // Paid and not yet used for a live run (for example declined, then fixed).
    if (listing.paidAt && (!listing.publishedAt || listing.publishedAt < listing.paidAt)) {
      return 'covered';
    }
    const credit = await this.useCredit(tx, orgId, kind);
    if (!credit) return 'payment_required';
    await tx.listing.update({ where: { id: listing.id }, data: { paidAt: new Date() } });
    return 'covered';
  }

  /** Throws 402 when this action must be paid for and the organization has no credit. */
  async requireCredit(tx: Tx, orgId: string, kind: 'org_verification' | 'sponsored_ad') {
    if (!(await this.settings.paymentRequired(kind))) return null;
    const credit = await this.useCredit(tx, orgId, kind);
    if (!credit) {
      throw new ProblemException(
        HttpStatus.PAYMENT_REQUIRED,
        ERROR_CODES.PAYMENT_REQUIRED,
        `${PRODUCT_KIND_LABELS[kind]} needs payment first. Choose a package on the pricing page.`,
      );
    }
    return credit;
  }

  // --- Wallet ------------------------------------------------------------------

  async wallet(orgId: string) {
    const wallet = await this.prisma.wallet.findUnique({
      where: { organizationId: orgId },
      select: {
        id: true,
        currency: true,
        balanceMinor: true,
        entries: { orderBy: { createdAt: 'desc' }, take: 50 },
      },
    });
    return wallet ?? { id: null, currency: 'NPR', balanceMinor: 0, entries: [] };
  }

  private async walletFor(tx: Tx, orgId: string, currency: string) {
    const wallet = await tx.wallet.upsert({
      where: { organizationId: orgId },
      create: { organizationId: orgId, currency },
      update: {},
    });
    if (wallet.currency !== currency) {
      throw badRequest(
        `This wallet holds ${wallet.currency}. Pay in ${wallet.currency} or use another method.`,
      );
    }
    return wallet;
  }

  /** Moves a wallet balance and writes its entry. Refuses to go below zero. */
  private async moveWallet(
    tx: Tx,
    walletId: string,
    deltaMinor: number,
    reason: 'topup' | 'purchase' | 'refund' | 'adjust',
    extra: { orderId?: string; note?: string; createdById?: string },
  ) {
    const updated = await tx.wallet.updateMany({
      where: { id: walletId, ...(deltaMinor < 0 ? { balanceMinor: { gte: -deltaMinor } } : {}) },
      data: { balanceMinor: { increment: deltaMinor } },
    });
    if (updated.count !== 1) throw conflict('There is not enough money in the wallet.');
    const wallet = await tx.wallet.findUniqueOrThrow({ where: { id: walletId } });
    await tx.walletEntry.create({
      data: {
        walletId,
        deltaMinor,
        balanceAfter: wallet.balanceMinor,
        reason,
        orderId: extra.orderId ?? null,
        note: extra.note ?? null,
        createdById: extra.createdById ?? null,
      },
    });
    return wallet;
  }

  async orgSummary(orgId: string) {
    const [wallet, credits, orders] = await Promise.all([
      this.wallet(orgId),
      this.prisma.billingCredit.findMany({
        where: {
          organizationId: orgId,
          remaining: { gt: 0 },
          OR: [{ expiresAt: null }, { expiresAt: { gt: new Date() } }],
        },
        orderBy: { createdAt: 'desc' },
      }),
      this.prisma.order.findMany({
        where: { organizationId: orgId },
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: ORDER_SELECT,
      }),
    ]);
    return { wallet, credits, orders: orders.map(shapeOrder) };
  }

  // --- Checkout ---------------------------------------------------------------

  /** Creates an order (or returns the one already made with this idempotency key). */
  async checkout(
    user: { id: string },
    orgId: string,
    canPay: (kind: ProductKind) => boolean,
    input: CheckoutInput,
    meta: RequestMeta,
  ) {
    if (!(await this.settings.paymentsOpen())) {
      throw conflict('Payments are switched off. Everything on NearFeeds is free right now.');
    }
    const existing = await this.prisma.order.findUnique({
      where: { idempotencyKey: `${user.id}:${input.idempotencyKey}` },
      select: ORDER_SELECT,
    });
    if (existing) return shapeOrder(existing);

    let kind: ProductKind;
    let title: string;
    let subtotal: number;
    let currency: string;
    let quantity = 1;
    let packageId: string | null = null;
    if (input.kind === 'wallet_topup') {
      kind = 'wallet_topup';
      const wallet = await this.prisma.wallet.findUnique({ where: { organizationId: orgId } });
      currency = wallet?.currency ?? 'NPR';
      subtotal = input.amountMinor!;
      title = `Wallet top-up, ${formatMinor(subtotal, currency)}`;
    } else {
      const pkg = await this.prisma.billingPackage.findUnique({ where: { id: input.packageId! } });
      if (!pkg || !pkg.isActive) throw notFound('This package is not on sale.');
      kind = pkg.kind as ProductKind;
      title = pkg.name;
      subtotal = pkg.priceMinor;
      currency = pkg.currency;
      quantity = pkg.quantity;
      packageId = pkg.id;
      if (kind === 'wallet_topup') {
        throw badRequest('Top up the wallet with an amount instead.');
      }
      if (
        (kind === 'premium_job' || kind === 'featured_listing') &&
        !(await this.settings.premiumEnabled())
      ) {
        throw conflict('Premium and featured boosts are switched off.');
      }
    }
    if (!canPay(kind)) {
      throw forbidden(
        'Your role in this organization cannot buy this. Ask an owner or a finance manager.',
      );
    }
    // The thing being paid for must belong to this organization and fit the package.
    if (input.targetType === 'listing') {
      const listing = await this.prisma.listing.findFirst({
        where: { id: input.targetId!, organizationId: orgId },
        select: {
          id: true,
          title: true,
          job: { select: { listingId: true } },
          sector: { select: { slug: true } },
        },
      });
      if (!listing) throw notFound('Job or listing not found.');
      const isJob = Boolean(listing.job);
      const fits = isJob
        ? kind === 'job_post' || kind === 'premium_job'
        : kind === 'listing_post' || kind === 'featured_listing';
      if (!fits) throw badRequest('This package is for a different kind of post.');
      title = `${title}: ${listing.title}`.slice(0, 150);
    } else if (kind === 'premium_job' || kind === 'featured_listing') {
      throw badRequest('Choose which job or listing to boost.');
    }

    const taxPercent = await this.settings.number(BILLING_SETTINGS.TAX_PERCENT);
    const tax = kind === 'wallet_topup' ? 0 : taxOn(subtotal, taxPercent);
    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          userId: user.id,
          organizationId: orgId,
          packageId,
          kind,
          title,
          quantity,
          subtotalMinor: subtotal,
          taxMinor: tax,
          totalMinor: subtotal + tax,
          currency,
          targetType: input.targetType ?? null,
          targetId: input.targetId ?? null,
          idempotencyKey: `${user.id}:${input.idempotencyKey}`,
          expiresAt: new Date(Date.now() + BILLING_RULES.orderTtlMinutes * 60_000),
        },
        select: ORDER_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_ORDER_CREATED,
          actorUserId: user.id,
          organizationId: orgId,
          targetType: 'order',
          targetId: created.id,
          metadata: { kind, total: created.totalMinor, currency },
        },
        meta,
        tx,
      );
      if (created.totalMinor === 0) {
        await this.markPaid(tx, created, { method: 'free', ref: null, data: {} });
      }
      return created;
    });
    return shapeOrder(
      await this.prisma.order.findUniqueOrThrow({ where: { id: order.id }, select: ORDER_SELECT }),
    );
  }

  /**
   * A person's own order for something they host themselves: the event
   * hosting fee. Priced from the active event hosting package.
   */
  async checkoutPersonal(
    user: { id: string },
    input: { kind: 'event_hosting'; targetType: 'event'; targetId: string; label: string },
    idempotencyKey: string,
    meta: RequestMeta,
  ) {
    if (!(await this.settings.paymentsOpen())) {
      throw conflict('Payments are switched off. Everything on NearFeeds is free right now.');
    }
    const key = `${user.id}:${idempotencyKey}`;
    const existing = await this.prisma.order.findUnique({
      where: { idempotencyKey: key },
      select: ORDER_SELECT,
    });
    if (existing) return shapeOrder(existing);
    // An unpaid order for the same thing is reused instead of piling up.
    const open = await this.prisma.order.findFirst({
      where: {
        userId: user.id,
        organizationId: null,
        kind: input.kind,
        targetType: input.targetType,
        targetId: input.targetId,
        status: { in: ['pending', 'awaiting_verification'] },
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
      select: ORDER_SELECT,
    });
    if (open) return shapeOrder(open);
    const pkg = await this.prisma.billingPackage.findFirst({
      where: { kind: input.kind, isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { priceMinor: 'asc' }],
    });
    if (!pkg) throw conflict('The hosting fee is not on sale right now. Try again later.');
    const taxPercent = await this.settings.number(BILLING_SETTINGS.TAX_PERCENT);
    const tax = taxOn(pkg.priceMinor, taxPercent);
    const order = await this.prisma.$transaction(async (tx) => {
      const created = await tx.order.create({
        data: {
          userId: user.id,
          organizationId: null,
          packageId: pkg.id,
          kind: input.kind,
          title: `${pkg.name}: ${input.label}`.slice(0, 150),
          quantity: 1,
          subtotalMinor: pkg.priceMinor,
          taxMinor: tax,
          totalMinor: pkg.priceMinor + tax,
          currency: pkg.currency,
          targetType: input.targetType,
          targetId: input.targetId,
          idempotencyKey: key,
          expiresAt: new Date(Date.now() + BILLING_RULES.orderTtlMinutes * 60_000),
        },
        select: ORDER_SELECT,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_ORDER_CREATED,
          actorUserId: user.id,
          targetType: 'order',
          targetId: created.id,
          metadata: { kind: input.kind, total: created.totalMinor, currency: created.currency },
        },
        meta,
        tx,
      );
      if (created.totalMinor === 0) {
        await this.markPaid(tx, created, { method: 'free', ref: null, data: {} });
      }
      return created;
    });
    return this.getOrder({ userId: user.id }, order.id);
  }

  /** A person's own orders for one thing, newest first. */
  personalOrdersFor(userId: string, targetType: string, targetId: string) {
    return this.prisma.order
      .findMany({
        where: { userId, organizationId: null, targetType, targetId },
        orderBy: { createdAt: 'desc' },
        take: 10,
        select: ORDER_SELECT,
      })
      .then((rows) => rows.map(shapeOrder));
  }

  async getOrder(scope: OrderScope, orderId: string) {
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, ...scopeWhere(scope) },
      select: ORDER_SELECT,
    });
    if (!order) throw notFound('Order not found.');
    return shapeOrder(order);
  }

  /** Where a provider sends the payer back. No query string: eSewa appends its own "?data=". */
  private returnUrl(scope: OrderScope, orderId: string, method: string, outcome = 'return') {
    const base = 'orgId' in scope ? `/employer/${scope.orgId}/billing` : '/my-events';
    return `${this.config.WEB_PUBLIC_URL}${base}/orders/${orderId}/${outcome}/${method}`;
  }

  /** Starts paying an order with a method. Returns what the browser does next. */
  async pay(
    user: { id: string; fullName: string; email: string | null; phone: string | null },
    scope: OrderScope,
    orderId: string,
    input: PayOrderInput,
    meta: RequestMeta,
  ): Promise<{ order: ReturnType<typeof shapeOrder>; next: NextStep }> {
    if (!(await this.settings.paymentsOpen())) throw conflict('Payments are switched off.');
    const orgId = scopeOrg(scope);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, ...scopeWhere(scope) },
      select: ORDER_SELECT,
    });
    if (!order) throw notFound('Order not found.');
    if (order.status === 'paid') return { order: shapeOrder(order), next: { type: 'done' } };
    if (order.status !== 'pending') throw conflict('This order can no longer be paid.');
    if (order.expiresAt < new Date()) {
      await this.prisma.order.updateMany({
        where: { id: order.id, status: 'pending' },
        data: { status: 'cancelled', failureReason: 'Expired before payment.' },
      });
      throw conflict('This order expired. Start again from the pricing page.');
    }
    const gateway = (await this.gateways()).find((g) => g.method === input.method);
    if (!gateway || !gateway.enabled || !BillingService.ready(gateway)) {
      throw badRequest('This payment method is not available.');
    }
    if (NPR_ONLY.has(gateway.method) && order.currency !== 'NPR') {
      throw badRequest(`${gateway.displayName} takes Nepali rupees only.`);
    }
    if (order.kind === 'wallet_topup' && gateway.method === 'wallet') {
      throw badRequest('Top up the wallet with another method.');
    }
    if (gateway.method === 'wallet' && !orgId) {
      throw badRequest('The wallet belongs to an organization. Choose another way to pay.');
    }

    switch (gateway.method) {
      case 'wallet': {
        await this.prisma.$transaction(async (tx) => {
          const wallet = await this.walletFor(tx, orgId!, order.currency);
          await this.moveWallet(tx, wallet.id, -order.totalMinor, 'purchase', {
            orderId: order.id,
            createdById: user.id,
            note: order.title,
          });
          await this.markPaid(tx, order, {
            method: 'wallet',
            ref: `wallet:${order.id}`,
            data: {},
            debitAccount: `wallet:${wallet.id}`,
          });
        });
        await this.notifyPaid(order);
        return { order: await this.getOrder(scope, orderId), next: { type: 'done' } };
      }
      case 'esewa': {
        const creds = this.esewaCreds(gateway);
        await this.prisma.order.update({
          where: { id: order.id },
          data: { method: 'esewa', gatewayRef: null },
        });
        const form = esewaForm({
          mode: gateway.mode,
          ...creds,
          orderId: order.id,
          subtotalMinor: order.subtotalMinor,
          taxMinor: order.taxMinor,
          totalMinor: order.totalMinor,
          successUrl: this.returnUrl(scope, order.id, 'esewa'),
          failureUrl: this.returnUrl(scope, order.id, 'esewa', 'cancelled'),
        });
        return {
          order: await this.getOrder(scope, orderId),
          next: { type: 'form', url: form.url, fields: form.fields },
        };
      }
      case 'khalti': {
        let started: { pidx: string; paymentUrl: string };
        try {
          started = await khaltiInitiate({
            mode: gateway.mode,
            secretKey: gateway.secrets['secretKey']!,
            orderId: order.id,
            orderName: order.title,
            totalMinor: order.totalMinor,
            returnUrl: this.returnUrl(scope, order.id, 'khalti'),
            websiteUrl: this.config.WEB_PUBLIC_URL,
            customer: { name: user.fullName, email: user.email, phone: user.phone },
          });
        } catch (error) {
          this.logger.warn({ err: error, orderId }, 'Khalti could not start a payment');
          throw this.gatewayDown('Khalti');
        }
        await this.prisma.order.update({
          where: { id: order.id },
          data: { method: 'khalti', gatewayRef: started.pidx },
        });
        return {
          order: await this.getOrder(scope, orderId),
          next: { type: 'redirect', url: started.paymentUrl },
        };
      }
      case 'stripe': {
        let session: { id: string; url: string };
        try {
          session = await stripeCreateSession({
            secretKey: gateway.secrets['secretKey']!,
            orderId: order.id,
            title: order.title,
            totalMinor: order.totalMinor,
            currency: order.currency,
            successUrl: `${this.returnUrl(scope, order.id, 'stripe')}?session_id={CHECKOUT_SESSION_ID}`,
            cancelUrl: this.returnUrl(scope, order.id, 'stripe', 'cancelled'),
            email: user.email,
          });
        } catch (error) {
          this.logger.warn({ err: error, orderId }, 'Stripe could not start a payment');
          throw this.gatewayDown('Card payments');
        }
        await this.prisma.order.update({
          where: { id: order.id },
          data: { method: 'stripe', gatewayRef: session.id },
        });
        return {
          order: await this.getOrder(scope, orderId),
          next: { type: 'redirect', url: session.url },
        };
      }
      case 'bank_transfer': {
        if (!input.payerReference) {
          // First step: show the account details.
          await this.prisma.order.update({
            where: { id: order.id },
            data: { method: 'bank_transfer' },
          });
          return {
            order: await this.getOrder(scope, orderId),
            next: {
              type: 'bank_details',
              details: gateway.publicConfig,
              instructions: gateway.instructions,
            },
          };
        }
        if (input.proofDocumentId) {
          const doc = await this.prisma.document.findFirst({
            where: { id: input.proofDocumentId, ownerUserId: user.id },
            select: { id: true },
          });
          if (!doc) throw badRequest('Upload the receipt again.');
        }
        await this.prisma.$transaction(async (tx) => {
          const moved = await tx.order.updateMany({
            where: { id: order.id, status: 'pending' },
            data: {
              status: 'awaiting_verification',
              method: 'bank_transfer',
              payerReference: input.payerReference ?? null,
              proofDocumentId: input.proofDocumentId ?? null,
              // A transfer can take days to arrive, so it does not expire while checked.
              expiresAt: new Date(Date.now() + 30 * 86_400_000),
            },
          });
          if (moved.count !== 1) throw conflict('This order can no longer be paid.');
          await this.audit.record(
            {
              action: AUDIT_ACTIONS.BILLING_ORDER_CREATED,
              actorUserId: user.id,
              ...(orgId ? { organizationId: orgId } : {}),
              targetType: 'order',
              targetId: order.id,
              metadata: {
                step: 'bank_transfer_submitted',
                reference: input.payerReference ?? null,
              },
            },
            meta,
            tx,
          );
        });
        return { order: await this.getOrder(scope, orderId), next: { type: 'done' } };
      }
    }
  }

  private gatewayDown(name: string) {
    return new ProblemException(
      HttpStatus.BAD_GATEWAY,
      ERROR_CODES.SERVICE_UNAVAILABLE,
      `${name} is not answering right now. Try again in a minute or choose another method.`,
    );
  }

  /**
   * Confirms a payment with its provider after the customer comes back. Safe to
   * call again: a paid order stays paid and is fulfilled once.
   */
  async confirm(
    scope: OrderScope,
    orderId: string,
    params: {
      data?: string | undefined;
      pidx?: string | undefined;
      session_id?: string | undefined;
    },
  ) {
    const orgId = scopeOrg(scope);
    const order = await this.prisma.order.findFirst({
      where: { id: orderId, ...scopeWhere(scope) },
      select: ORDER_SELECT,
    });
    if (!order) throw notFound('Order not found.');
    if (order.status !== 'pending') return shapeOrder(order);
    const gateway = (await this.gateways()).find((g) => g.method === order.method);
    if (!gateway) throw badRequest('This order has no payment method yet.');

    const result = await this.verifyWithGateway(gateway, order, params);
    if (result.paid) {
      const paid = await this.prisma.$transaction((tx) =>
        this.markPaid(tx, order, { method: gateway.method, ref: result.ref, data: result.data }),
      );
      if (paid) await this.notifyPaid(order);
    } else if (result.failed) {
      await this.prisma.order.updateMany({
        where: { id: order.id, status: 'pending' },
        data: {
          status: 'failed',
          failureReason: result.reason ?? 'The payment did not go through.',
        },
      });
      this.audit.recordQuietly(
        {
          action: AUDIT_ACTIONS.BILLING_ORDER_FAILED,
          actorUserId: order.userId,
          ...(orgId ? { organizationId: orgId } : {}),
          targetType: 'order',
          targetId: order.id,
          metadata: { method: gateway.method, reason: result.reason ?? null },
        },
        null,
      );
    }
    return this.getOrder(scope, orderId);
  }

  private async verifyWithGateway(
    gateway: GatewayConfig,
    order: Pick<OrderRow, 'id' | 'totalMinor' | 'currency' | 'gatewayRef'>,
    params: {
      data?: string | undefined;
      pidx?: string | undefined;
      session_id?: string | undefined;
    },
  ): Promise<{
    paid: boolean;
    failed: boolean;
    ref: string | null;
    data: Prisma.InputJsonObject;
    reason?: string;
  }> {
    const none = { paid: false, failed: false, ref: null, data: {} };
    try {
      switch (gateway.method) {
        case 'esewa': {
          const creds = this.esewaCreds(gateway);
          // The redirect's signed data is a hint; eSewa's status API is the proof.
          if (params.data) {
            const cb = esewaReadCallback(params.data, creds.secretKey);
            if (
              !cb ||
              cb.transaction_uuid !== order.id ||
              !esewaAmountMatches(cb.total_amount, order.totalMinor)
            ) {
              return none;
            }
          }
          const status = await esewaStatus({
            mode: gateway.mode,
            productCode: creds.productCode,
            orderId: order.id,
            totalMinor: order.totalMinor,
          });
          if (status.status === 'COMPLETE') {
            return {
              paid: true,
              failed: false,
              ref: status.refId ?? `esewa:${order.id}`,
              data: { status: status.status },
            };
          }
          if (
            ['CANCELED', 'NOT_FOUND', 'FULL_REFUND'].includes(status.status) &&
            params.data === undefined
          ) {
            return {
              paid: false,
              failed: true,
              ref: null,
              data: {},
              reason: `eSewa says ${status.status}.`,
            };
          }
          return none;
        }
        case 'khalti': {
          const pidx = order.gatewayRef;
          if (!pidx || (params.pidx && params.pidx !== pidx)) return none;
          const r = await khaltiLookup({
            mode: gateway.mode,
            secretKey: gateway.secrets['secretKey']!,
            pidx,
          });
          if (r.status === 'Completed' && r.totalAmount === order.totalMinor) {
            return {
              paid: true,
              failed: false,
              ref: pidx,
              data: { transactionId: r.transactionId },
            };
          }
          if (['Expired', 'User canceled', 'Refunded'].includes(r.status)) {
            return {
              paid: false,
              failed: true,
              ref: null,
              data: {},
              reason: `Khalti says ${r.status}.`,
            };
          }
          return none;
        }
        case 'stripe': {
          const sessionId = order.gatewayRef;
          if (!sessionId || (params.session_id && params.session_id !== sessionId)) return none;
          const s = await stripeGetSession({ secretKey: gateway.secrets['secretKey']!, sessionId });
          if (
            s.payment_status === 'paid' &&
            s.client_reference_id === order.id &&
            s.amount_total === order.totalMinor &&
            s.currency?.toUpperCase() === order.currency
          ) {
            return {
              paid: true,
              failed: false,
              ref: sessionId,
              data: { paymentIntent: s.payment_intent },
            };
          }
          return none;
        }
        default:
          return none;
      }
    } catch (error) {
      this.logger.warn({ err: error, orderId: order.id }, 'Payment check failed');
      throw this.gatewayDown(gateway.displayName);
    }
  }

  /** Stripe's webhook, for customers who close the tab before coming back. */
  async stripeWebhook(raw: Buffer | undefined, signature: string | undefined) {
    const gateway = (await this.gateways()).find((g) => g.method === 'stripe');
    const secret = gateway?.secrets['webhookSecret'];
    if (!gateway || !secret || !raw || !stripeVerifyWebhook(raw, signature, secret)) {
      throw badRequest('Invalid signature.');
    }
    const event = JSON.parse(raw.toString('utf8')) as {
      type?: string;
      data?: { object?: { id?: string; client_reference_id?: string } };
    };
    if (event.type !== 'checkout.session.completed') return { received: true };
    const orderId = event.data?.object?.client_reference_id;
    if (!orderId) return { received: true };
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: ORDER_SELECT,
    });
    if (order && order.status === 'pending') {
      const scope: OrderScope = order.organizationId
        ? { orgId: order.organizationId }
        : { userId: order.userId };
      await this.confirm(scope, order.id, { session_id: event.data?.object?.id });
    }
    return { received: true };
  }

  // --- Paying and fulfilling ----------------------------------------------------

  /**
   * Marks an order paid, writes the ledger and fulfils it, once. Returns false
   * when another request already did.
   */
  async markPaid(
    tx: Tx,
    order: Pick<
      OrderRow,
      | 'id'
      | 'organizationId'
      | 'kind'
      | 'subtotalMinor'
      | 'taxMinor'
      | 'totalMinor'
      | 'currency'
      | 'userId'
      | 'quantity'
      | 'packageId'
      | 'targetType'
      | 'targetId'
      | 'title'
    >,
    payment: {
      method: string;
      ref: string | null;
      data: Prisma.InputJsonObject;
      debitAccount?: string;
      actorId?: string;
    },
  ): Promise<boolean> {
    const now = new Date();
    const claimed = await tx.order.updateMany({
      where: { id: order.id, status: { in: ['pending', 'awaiting_verification'] } },
      data: {
        status: 'paid',
        method: payment.method,
        ...(payment.ref ? { gatewayRef: payment.ref } : {}),
        gatewayData: payment.data,
        paidAt: now,
        ...(payment.actorId ? { verifiedById: payment.actorId } : {}),
      },
    });
    if (claimed.count !== 1) return false;

    const debit = payment.debitAccount ?? `gateway:${payment.method}`;
    if (order.totalMinor > 0) {
      if (order.kind === 'wallet_topup') {
        const wallet = await this.walletFor(tx, order.organizationId!, order.currency);
        await this.moveWallet(tx, wallet.id, order.subtotalMinor, 'topup', {
          orderId: order.id,
          createdById: order.userId,
          note: 'Top-up',
        });
        await tx.ledgerEntry.create({
          data: {
            orderId: order.id,
            debit,
            credit: `wallet:${wallet.id}`,
            amountMinor: order.subtotalMinor,
            currency: order.currency,
            memo: order.title.slice(0, 200),
          },
        });
      } else {
        if (order.subtotalMinor > 0) {
          await tx.ledgerEntry.create({
            data: {
              orderId: order.id,
              debit,
              credit: 'revenue',
              amountMinor: order.subtotalMinor,
              currency: order.currency,
              memo: order.title.slice(0, 200),
            },
          });
        }
        if (order.taxMinor > 0) {
          await tx.ledgerEntry.create({
            data: {
              orderId: order.id,
              debit,
              credit: 'tax',
              amountMinor: order.taxMinor,
              currency: order.currency,
              memo: `Tax on ${order.title}`.slice(0, 200),
            },
          });
        }
      }
    }
    await this.fulfil(tx, order);
    await tx.order.update({ where: { id: order.id }, data: { fulfilledAt: new Date() } });
    await this.audit.record(
      {
        action: AUDIT_ACTIONS.BILLING_ORDER_PAID,
        actorUserId: payment.actorId ?? order.userId,
        ...(order.organizationId ? { organizationId: order.organizationId } : {}),
        targetType: 'order',
        targetId: order.id,
        metadata: { method: payment.method, total: order.totalMinor, currency: order.currency },
      },
      null,
      tx,
    );
    return true;
  }

  /** Gives the customer what they paid for. */
  private async fulfil(
    tx: Tx,
    order: Pick<
      OrderRow,
      'id' | 'organizationId' | 'kind' | 'quantity' | 'packageId' | 'targetType' | 'targetId'
    >,
  ) {
    if (order.kind === 'event_hosting') {
      if (order.targetType === 'event' && order.targetId) {
        await releasePaidEvent(tx, order.targetId);
      }
      return;
    }
    const orgId = order.organizationId;
    if (!orgId) return;
    const pkg = order.packageId
      ? await tx.billingPackage.findUnique({ where: { id: order.packageId } })
      : null;
    const kind = order.kind as ProductKind;
    switch (kind) {
      case 'wallet_topup':
      case 'event_hosting':
        return;
      case 'premium_job':
      case 'featured_listing': {
        if (order.targetType !== 'listing' || !order.targetId) return;
        await this.promotion.promote(
          tx,
          order.targetId,
          kind === 'premium_job' ? 'premium' : 'featured',
          pkg?.durationDays ?? 7,
        );
        return;
      }
      case 'job_post':
      case 'listing_post':
      case 'org_verification':
      case 'sponsored_ad': {
        const credit = await tx.billingCredit.create({
          data: {
            organizationId: orgId,
            kind,
            remaining: order.quantity,
            adViews: pkg?.adViews ?? null,
            orderId: order.id,
            expiresAt: pkg?.durationDays
              ? new Date(Date.now() + pkg.durationDays * 86_400_000)
              : null,
          },
        });
        // Paying for a job or listing that waits for payment releases it at once.
        if (
          (kind === 'job_post' || kind === 'listing_post') &&
          order.targetType === 'listing' &&
          order.targetId
        ) {
          const listing = await tx.listing.findFirst({
            where: { id: order.targetId, organizationId: orgId, status: 'awaiting_payment' },
            select: { id: true },
          });
          if (listing) {
            await tx.billingCredit.update({
              where: { id: credit.id },
              data: { remaining: { decrement: 1 } },
            });
            await this.promotion.releasePaid(tx, listing.id);
          }
        }
        return;
      }
    }
  }

  private async notifyPaid(
    order: Pick<
      OrderRow,
      'userId' | 'title' | 'totalMinor' | 'currency' | 'organizationId' | 'kind' | 'targetId'
    >,
  ) {
    await this.notifications
      .notify([order.userId], {
        type: N.PAYMENT_RECEIVED,
        title: 'Payment received',
        body: `${formatMinor(order.totalMinor, order.currency)} for ${order.title}. Thank you.`,
        link:
          order.kind === 'event_hosting' && order.targetId
            ? `/my-events/${order.targetId}`
            : order.organizationId
              ? `/employer/${order.organizationId}/billing`
              : null,
        email: true,
      })
      .catch(() => undefined);
  }

  async cancel(scope: OrderScope, orderId: string, userId: string, meta: RequestMeta) {
    const orgId = scopeOrg(scope);
    const updated = await this.prisma.order.updateMany({
      where: { id: orderId, ...scopeWhere(scope), status: 'pending' },
      data: { status: 'cancelled', failureReason: 'Cancelled by the customer.' },
    });
    if (updated.count === 1) {
      this.audit.recordQuietly(
        {
          action: AUDIT_ACTIONS.BILLING_ORDER_CANCELLED,
          actorUserId: userId,
          ...(orgId ? { organizationId: orgId } : {}),
          targetType: 'order',
          targetId: orderId,
        },
        meta,
      );
    }
    return this.getOrder(scope, orderId);
  }

  // --- Admin ---------------------------------------------------------------------

  async adminOverview() {
    const since = new Date(Date.now() - 30 * 86_400_000);
    const [byStatus, revenue, waiting] = await Promise.all([
      this.prisma.order.groupBy({ by: ['status'], _count: { _all: true } }),
      this.prisma.order.groupBy({
        by: ['currency'],
        where: { status: 'paid', paidAt: { gte: since }, kind: { not: 'wallet_topup' } },
        _sum: { subtotalMinor: true, taxMinor: true },
        _count: { _all: true },
      }),
      this.prisma.order.count({ where: { status: 'awaiting_verification' } }),
    ]);
    return {
      orders: Object.fromEntries(byStatus.map((r) => [r.status, r._count._all])),
      last30Days: revenue.map((r) => ({
        currency: r.currency,
        revenueMinor: r._sum.subtotalMinor ?? 0,
        taxMinor: r._sum.taxMinor ?? 0,
        orders: r._count._all,
      })),
      awaitingVerification: waiting,
    };
  }

  async adminOrders(query: {
    status: string;
    method?: string | undefined;
    organizationId?: string | undefined;
    q?: string | undefined;
  }) {
    const num = query.q?.match(/^(?:NF-)?0*(\d{1,12})$/i)?.[1];
    const rows = await this.prisma.order.findMany({
      where: {
        ...(query.status !== 'all' ? { status: query.status as never } : {}),
        ...(query.method ? { method: query.method } : {}),
        ...(query.organizationId ? { organizationId: query.organizationId } : {}),
        ...(query.q
          ? {
              OR: [
                ...(num ? [{ number: BigInt(num) }] : []),
                { title: { contains: query.q, mode: 'insensitive' as const } },
                { payerReference: { contains: query.q, mode: 'insensitive' as const } },
                { organization: { name: { contains: query.q, mode: 'insensitive' as const } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: query.status === 'awaiting_verification' ? 'asc' : 'desc' },
      take: 200,
      select: { ...ORDER_SELECT, organization: { select: { id: true, name: true, slug: true } } },
    });
    return rows.map(shapeOrder);
  }

  /** Finance confirms or rejects a bank transfer. */
  async adminDecideOrder(
    actorId: string,
    orderId: string,
    input: { decision: 'approve' | 'reject'; note?: string | undefined },
    meta: RequestMeta,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: ORDER_SELECT,
    });
    if (!order) throw notFound('Order not found.');
    if (!['awaiting_verification', 'pending'].includes(order.status)) {
      throw conflict('Only orders waiting for payment or checking can be decided.');
    }
    if (input.decision === 'approve') {
      await this.prisma.$transaction(async (tx) => {
        await this.markPaid(tx, order, {
          method: order.method ?? 'bank_transfer',
          ref: order.payerReference ?? `manual:${order.id}`,
          data: { confirmedBy: actorId, note: input.note ?? null },
          actorId,
        });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.BILLING_ORDER_VERIFIED,
            actorUserId: actorId,
            ...(order.organizationId ? { organizationId: order.organizationId } : {}),
            targetType: 'order',
            targetId: order.id,
            metadata: { note: input.note ?? null },
          },
          meta,
          tx,
        );
      });
      await this.notifyPaid(order);
    } else {
      await this.prisma.$transaction(async (tx) => {
        await tx.order.update({
          where: { id: order.id },
          data: {
            status: 'failed',
            failureReason: input.note ?? 'We could not find this payment.',
            verifiedById: actorId,
          },
        });
        await this.audit.record(
          {
            action: AUDIT_ACTIONS.BILLING_ORDER_REJECTED,
            actorUserId: actorId,
            ...(order.organizationId ? { organizationId: order.organizationId } : {}),
            targetType: 'order',
            targetId: order.id,
            metadata: { note: input.note ?? null },
          },
          meta,
          tx,
        );
        await this.notifications.notify(
          [order.userId],
          {
            type: N.PAYMENT_REJECTED,
            title: 'We could not confirm your payment',
            body:
              input.note ??
              `Your payment for ${order.title} was not found. Contact us with your receipt.`,
            link: order.organizationId ? `/employer/${order.organizationId}/billing` : null,
            email: true,
          },
          tx,
        );
      });
    }
    return this.adminOrder(orderId);
  }

  async adminOrder(orderId: string) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { ...ORDER_SELECT, organization: { select: { id: true, name: true, slug: true } } },
    });
    if (!order) throw notFound('Order not found.');
    const ledger = await this.prisma.ledgerEntry.findMany({
      where: { orderId },
      orderBy: { createdAt: 'asc' },
    });
    return { ...shapeOrder(order), ledger };
  }

  /**
   * Refunds a paid order to the organization's wallet, or to the card for Stripe.
   * eSewa, Khalti and bank refunds go back through the provider's own dashboard,
   * so for those "original" records the refund after finance sends it.
   */
  async refund(
    actorId: string,
    orderId: string,
    input: { to: 'wallet' | 'original'; note?: string | undefined },
    meta: RequestMeta,
  ) {
    const order = await this.prisma.order.findUnique({
      where: { id: orderId },
      select: { ...ORDER_SELECT, gatewayData: true },
    });
    if (!order) throw notFound('Order not found.');
    if (order.status !== 'paid') throw conflict('Only paid orders can be refunded.');
    if (order.totalMinor === 0) throw conflict('Nothing was paid for this order.');
    if (order.kind === 'wallet_topup' && input.to === 'wallet') {
      throw badRequest('A wallet top-up is refunded to the original method.');
    }
    if (input.to === 'wallet' && !order.organizationId)
      throw badRequest('This order has no organization.');

    if (input.to === 'original' && order.method === 'stripe') {
      const gateway = (await this.gateways()).find((g) => g.method === 'stripe');
      const intent = (order.gatewayData as { paymentIntent?: string } | null)?.paymentIntent;
      if (!gateway?.secrets['secretKey'] || !intent)
        throw conflict('Stripe details for this payment are missing.');
      try {
        await stripeRefund({
          secretKey: gateway.secrets['secretKey'],
          paymentIntent: intent,
          amountMinor: order.totalMinor,
          orderId: order.id,
        });
      } catch (error) {
        this.logger.warn({ err: error, orderId }, 'Stripe refund failed');
        throw this.gatewayDown('Stripe');
      }
    }

    await this.prisma.$transaction(async (tx) => {
      const claimed = await tx.order.updateMany({
        where: { id: order.id, status: 'paid' },
        data: { status: 'refunded', refundedAt: new Date(), note: input.note ?? null },
      });
      if (claimed.count !== 1) throw conflict('This order was already refunded.');
      if (order.kind === 'wallet_topup') {
        // Take the topped-up money back out of the wallet.
        const wallet = await this.walletFor(tx, order.organizationId!, order.currency);
        await this.moveWallet(tx, wallet.id, -order.subtotalMinor, 'refund', {
          orderId: order.id,
          createdById: actorId,
          note: input.note ?? 'Top-up refunded',
        });
      }
      let creditAccount = `gateway:${order.method ?? 'manual'}`;
      if (input.to === 'wallet') {
        const wallet = await this.walletFor(tx, order.organizationId!, order.currency);
        await this.moveWallet(tx, wallet.id, order.totalMinor, 'refund', {
          orderId: order.id,
          createdById: actorId,
          note: input.note ?? `Refund for ${order.title}`,
        });
        creditAccount = `wallet:${wallet.id}`;
      }
      await tx.ledgerEntry.create({
        data: {
          orderId: order.id,
          debit: 'refunds',
          credit: creditAccount,
          amountMinor: order.totalMinor,
          currency: order.currency,
          memo: `Refund: ${order.title}`.slice(0, 200),
          createdById: actorId,
        },
      });
      // Unused credits bought with this order are withdrawn.
      await tx.billingCredit.updateMany({ where: { orderId: order.id }, data: { remaining: 0 } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_ORDER_REFUNDED,
          actorUserId: actorId,
          ...(order.organizationId ? { organizationId: order.organizationId } : {}),
          targetType: 'order',
          targetId: order.id,
          metadata: {
            to: input.to,
            total: order.totalMinor,
            currency: order.currency,
            note: input.note ?? null,
          },
        },
        meta,
        tx,
      );
      await this.notifications.notify(
        [order.userId],
        {
          type: N.PAYMENT_REFUNDED,
          title: 'Refund issued',
          body:
            input.to === 'wallet'
              ? `${formatMinor(order.totalMinor, order.currency)} for ${order.title} is back in your NearFeeds wallet.`
              : `${formatMinor(order.totalMinor, order.currency)} for ${order.title} was refunded to your original payment method.`,
          link: order.organizationId ? `/employer/${order.organizationId}/billing` : null,
          email: true,
        },
        tx,
      );
    });
    return this.adminOrder(orderId);
  }

  async adjustWallet(
    actorId: string,
    orgId: string,
    input: { deltaMinor: number; note: string },
    meta: RequestMeta,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true },
    });
    if (!org) throw notFound('Organization not found.');
    await this.prisma.$transaction(async (tx) => {
      const wallet = await tx.wallet.upsert({
        where: { organizationId: orgId },
        create: { organizationId: orgId },
        update: {},
      });
      await this.moveWallet(tx, wallet.id, input.deltaMinor, 'adjust', {
        note: input.note,
        createdById: actorId,
      });
      await tx.ledgerEntry.create({
        data: {
          debit: input.deltaMinor > 0 ? 'adjustments' : `wallet:${wallet.id}`,
          credit: input.deltaMinor > 0 ? `wallet:${wallet.id}` : 'adjustments',
          amountMinor: Math.abs(input.deltaMinor),
          currency: wallet.currency,
          memo: input.note.slice(0, 200),
          createdById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_WALLET_ADJUSTED,
          actorUserId: actorId,
          organizationId: orgId,
          targetType: 'wallet',
          targetId: wallet.id,
          metadata: { deltaMinor: input.deltaMinor, note: input.note },
        },
        meta,
        tx,
      );
    });
    return this.orgSummary(orgId);
  }

  async grantCredit(
    actorId: string,
    orgId: string,
    input: z.output<typeof creditGrantSchema>,
    meta: RequestMeta,
  ) {
    const org = await this.prisma.organization.findUnique({
      where: { id: orgId },
      select: { id: true },
    });
    if (!org) throw notFound('Organization not found.');
    await this.prisma.$transaction(async (tx) => {
      const credit = await tx.billingCredit.create({
        data: {
          organizationId: orgId,
          kind: input.kind,
          remaining: input.quantity,
          adViews: input.adViews ?? null,
          note: input.note,
          expiresAt: input.days ? new Date(Date.now() + input.days * 86_400_000) : null,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_CREDIT_GRANTED,
          actorUserId: actorId,
          organizationId: orgId,
          targetType: 'credit',
          targetId: credit.id,
          metadata: { kind: input.kind, quantity: input.quantity, note: input.note },
        },
        meta,
        tx,
      );
    });
    return this.orgSummary(orgId);
  }

  // --- Packages and gateways (admin) -----------------------------------------------

  async createPackage(actorId: string, input: BillingPackageInput, meta: RequestMeta) {
    const count = await this.prisma.billingPackage.count();
    if (count >= BILLING_RULES.maxPackages) throw conflict('Delete or reuse a package first.');
    const taken = await this.prisma.billingPackage.findUnique({ where: { code: input.code } });
    if (taken) throw conflict('Another package already uses that code.');
    return this.prisma.$transaction(async (tx) => {
      const pkg = await tx.billingPackage.create({
        data: { ...input, description: input.description ?? null },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_PACKAGE_SAVED,
          actorUserId: actorId,
          targetType: 'package',
          targetId: pkg.id,
          metadata: {
            created: true,
            after: JSON.parse(JSON.stringify(pkg)) as Prisma.InputJsonObject,
          },
        },
        meta,
        tx,
      );
      return pkg;
    });
  }

  /** Price changes keep their history in the audit log; orders keep the price paid. */
  async updatePackage(
    actorId: string,
    id: string,
    input: z.output<typeof billingPackageUpdateSchema>,
    meta: RequestMeta,
  ) {
    const before = await this.prisma.billingPackage.findUnique({ where: { id } });
    if (!before) throw notFound('Package not found.');
    return this.prisma.$transaction(async (tx) => {
      const pkg = await tx.billingPackage.update({
        where: { id },
        data: Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)),
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_PACKAGE_SAVED,
          actorUserId: actorId,
          targetType: 'package',
          targetId: id,
          metadata: {
            before: JSON.parse(JSON.stringify(before)) as Prisma.InputJsonObject,
            after: JSON.parse(JSON.stringify(pkg)) as Prisma.InputJsonObject,
          },
        },
        meta,
        tx,
      );
      return pkg;
    });
  }

  /** Packages that were sold are switched off instead of deleted. */
  async deletePackage(actorId: string, id: string, meta: RequestMeta) {
    const pkg = await this.prisma.billingPackage.findUnique({
      where: { id },
      select: { id: true, _count: { select: { orders: true } } },
    });
    if (!pkg) throw notFound('Package not found.');
    await this.prisma.$transaction(async (tx) => {
      if (pkg._count.orders > 0) {
        await tx.billingPackage.update({ where: { id }, data: { isActive: false } });
      } else {
        await tx.billingPackage.delete({ where: { id } });
      }
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_PACKAGE_SAVED,
          actorUserId: actorId,
          targetType: 'package',
          targetId: id,
          metadata: { deleted: pkg._count.orders === 0, deactivated: pkg._count.orders > 0 },
        },
        meta,
        tx,
      );
    });
    return { deleted: pkg._count.orders === 0 };
  }

  /** Payment methods for admins: secrets are reported only as set or not set. */
  async adminGateways() {
    return (await this.gateways()).map((g) => ({
      method: g.method,
      enabled: g.enabled,
      mode: g.mode,
      displayName: g.displayName,
      instructions: g.instructions,
      publicConfig: g.publicConfig,
      secretsSet: Object.fromEntries(Object.entries(g.secrets).map(([k, v]) => [k, Boolean(v)])),
      ready: BillingService.ready(g),
    }));
  }

  async updateGateway(
    actorId: string,
    method: string,
    input: z.output<typeof paymentGatewaySchema>,
    meta: RequestMeta,
  ) {
    const current = (await this.gateways()).find((g) => g.method === method);
    if (!current) throw notFound('Payment method not found.');
    const secrets = { ...current.secrets };
    for (const [k, v] of Object.entries(input.secrets ?? {})) {
      if (v) secrets[k] = v; // blank keeps the saved secret
    }
    if (input.secrets?.['clear'] === 'all') for (const k of Object.keys(secrets)) delete secrets[k];
    await this.prisma.$transaction(async (tx) => {
      await tx.paymentGateway.update({
        where: { method },
        data: {
          ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
          ...(input.mode ? { mode: input.mode } : {}),
          ...(input.displayName ? { displayName: input.displayName } : {}),
          ...(input.instructions !== undefined ? { instructions: input.instructions } : {}),
          ...(input.sortOrder !== undefined ? { sortOrder: input.sortOrder } : {}),
          ...(input.publicConfig
            ? { publicConfig: { ...current.publicConfig, ...input.publicConfig } }
            : {}),
          secretsEnc: Object.keys(secrets).length
            ? encrypt(JSON.stringify(secrets), this.key)
            : null,
          updatedById: actorId,
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.BILLING_GATEWAY_SAVED,
          actorUserId: actorId,
          targetType: 'payment_gateway',
          targetId: method,
          metadata: {
            enabled: input.enabled ?? current.enabled,
            mode: input.mode ?? current.mode,
            secretsChanged: Object.keys(input.secrets ?? {}).filter((k) => input.secrets?.[k]),
          },
        },
        meta,
        tx,
      );
    });
    return (await this.adminGateways()).find((g) => g.method === method);
  }

  /** Orders still waiting for a gateway after their time are closed (worker or admin). */
  async expireStale() {
    const res = await this.prisma.order.updateMany({
      where: { status: 'pending', expiresAt: { lt: new Date() } },
      data: { status: 'cancelled', failureReason: 'Expired before payment.' },
    });
    return res.count;
  }
}
