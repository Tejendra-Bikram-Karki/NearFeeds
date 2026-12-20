import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  ORGANIZATION_PERMISSIONS as O,
  type OrganizationPermission,
  type ProductKind,
} from '@nearfeeds/constants';
import { checkoutSchema, confirmOrderSchema, payOrderSchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { RateLimitService } from '../common/rate-limit.service';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { type OrgRequest, RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { BillingService } from './billing.service';
import { FxService } from './fx.service';

const uuid = new ParseUUIDPipe();

/** Who in an organization may buy what (SRS 18: recruiters do not see finances). */
const BUYERS: Record<ProductKind, OrganizationPermission[]> = {
  job_post: [O.BILLING_MANAGE, O.JOBS_PUBLISH],
  premium_job: [O.BILLING_MANAGE, O.JOBS_PUBLISH],
  listing_post: [O.BILLING_MANAGE, O.JOBS_PUBLISH],
  featured_listing: [O.BILLING_MANAGE, O.JOBS_PUBLISH],
  org_verification: [O.BILLING_MANAGE, O.PROFILE_MANAGE],
  sponsored_ad: [O.BILLING_MANAGE, O.PROFILE_MANAGE],
  // Hosting fees are paid by the organizer from Events, not from the pricing page.
  event_hosting: [],
  wallet_topup: [O.BILLING_MANAGE],
};

@ApiTags('Billing')
@Controller()
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly fx: FxService,
    private readonly limits: RateLimitService,
  ) {}

  /** Prices, switches and payment methods for the pricing and checkout pages. */
  @Public()
  @Get('billing/config')
  async config() {
    return { data: await this.billing.publicConfig() };
  }

  /** Exchange rates and the visitor's likely currency, for local prices. */
  @Public()
  @Get('billing/fx')
  async rates(@Req() req: { headers: Record<string, string | string[] | undefined> }) {
    return { data: await this.fx.publicRates(req.headers) };
  }

  /** connectIPS returns payers to one fixed address: find which order it was. */
  @Get('billing/connectips/:txnId')
  async connectIps(@Auth() auth: AuthContext, @Param('txnId') txnId: string) {
    return { data: await this.billing.findConnectIpsOrder(auth.user.id, txnId.slice(0, 40)) };
  }

  @Public()
  @Get('billing/packages')
  async packages() {
    return { data: await this.billing.listPackages(false) };
  }

  /** Stripe calls this; the signature, not a session, proves who it is. */
  @Public()
  @Post('billing/webhooks/stripe')
  @HttpCode(HttpStatus.OK)
  async stripe(
    @Req() req: OrgRequest & { rawBody?: Buffer },
    @Headers('stripe-signature') signature: string | undefined,
  ) {
    return this.billing.stripeWebhook(req.rawBody, signature);
  }

  @Get('orgs/:orgId/billing')
  @RequireOrgPermissions(O.BILLING_READ)
  async summary(@Param('orgId', uuid) orgId: string) {
    return { data: await this.billing.orgSummary(orgId) };
  }

  @Post('orgs/:orgId/billing/checkout')
  @RequireOrgPermissions()
  async checkout(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Body(new ZodPipe(checkoutSchema)) body: z.output<typeof checkoutSchema>,
    @Req() req: OrgRequest,
  ) {
    await this.limits.consume('checkout', auth.user.id, [30, 3600]);
    const perms = req.orgAccess?.permissions ?? new Set();
    const canPay = (kind: ProductKind) => BUYERS[kind].some((p) => perms.has(p));
    return {
      data: await this.billing.checkout(
        auth.user,
        orgId,
        canPay,
        { ...body, organizationId: orgId },
        requestMeta(req),
      ),
    };
  }

  /** Any member who can see the order may look at it (the buyer is often not finance). */
  @Get('orgs/:orgId/billing/orders/:orderId')
  @RequireOrgPermissions()
  async order(@Param('orgId', uuid) orgId: string, @Param('orderId', uuid) orderId: string) {
    return { data: await this.billing.getOrder({ orgId }, orderId) };
  }

  @Post('orgs/:orgId/billing/orders/:orderId/pay')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async pay(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Param('orderId', uuid) orderId: string,
    @Body(new ZodPipe(payOrderSchema)) body: z.output<typeof payOrderSchema>,
    @Req() req: OrgRequest,
  ) {
    await this.limits.consume('pay', auth.user.id, [30, 600]);
    return { data: await this.billing.pay(auth.user, { orgId }, orderId, body, requestMeta(req)) };
  }

  /** The return page sends what the provider gave it; the server checks with the provider. */
  @Post('orgs/:orgId/billing/orders/:orderId/confirm')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async confirm(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Param('orderId', uuid) orderId: string,
    @Body(new ZodPipe(confirmOrderSchema)) body: z.output<typeof confirmOrderSchema>,
  ) {
    await this.limits.consume('confirm', auth.user.id, [60, 600]);
    return { data: await this.billing.confirm({ orgId }, orderId, body) };
  }

  @Post('orgs/:orgId/billing/orders/:orderId/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async cancel(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Param('orderId', uuid) orderId: string,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.billing.cancel({ orgId }, orderId, auth.user.id, requestMeta(req)) };
  }
}
