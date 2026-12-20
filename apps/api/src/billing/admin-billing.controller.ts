import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  adminOrderDecisionSchema,
  adminOrdersQuerySchema,
  billingPackageSchema,
  billingPackageUpdateSchema,
  creditGrantSchema,
  fxSettingsSchema,
  paymentGatewaySchema,
  sectorRulesSchema,
  refundSchema,
  walletAdjustSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { BillingService } from './billing.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Admin')
@Controller('admin/billing')
export class AdminBillingController {
  constructor(private readonly billing: BillingService) {}

  @Get('overview')
  @RequirePermissions(P.BILLING_READ)
  async overview() {
    return { data: await this.billing.adminOverview() };
  }

  @Get('packages')
  @RequirePermissions(P.BILLING_READ)
  async packages() {
    return { data: await this.billing.listPackages(true) };
  }

  @Post('packages')
  @RequirePermissions(P.BILLING_MANAGE)
  async createPackage(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(billingPackageSchema)) body: z.output<typeof billingPackageSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.createPackage(auth.user.id, body, requestMeta(req)) };
  }

  @Patch('packages/:id')
  @RequirePermissions(P.BILLING_MANAGE)
  async updatePackage(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(billingPackageUpdateSchema))
    body: z.output<typeof billingPackageUpdateSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.updatePackage(auth.user.id, id, body, requestMeta(req)) };
  }

  @Delete('packages/:id')
  @RequirePermissions(P.BILLING_MANAGE)
  async deletePackage(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.deletePackage(auth.user.id, id, requestMeta(req)) };
  }

  @Get('gateways')
  @RequirePermissions(P.PAYMENTS_CONFIGURE)
  async gateways() {
    return { data: await this.billing.adminGateways() };
  }

  @Patch('gateways/:method')
  @RequirePermissions(P.PAYMENTS_CONFIGURE)
  async updateGateway(
    @Auth() auth: AuthContext,
    @Param('method') method: string,
    @Body(new ZodPipe(paymentGatewaySchema)) body: z.output<typeof paymentGatewaySchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.billing.updateGateway(
        auth.user.id,
        method.slice(0, 20),
        body,
        requestMeta(req),
      ),
    };
  }

  @Get('sectors')
  @RequirePermissions(P.BILLING_READ)
  async sectors() {
    return { data: await this.billing.adminSectorRules() };
  }

  /** Charging a sector only applies once charging and payments are switched on. */
  @Patch('sectors')
  @RequirePermissions(P.BILLING_ACTIVATE)
  async saveSectors(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(sectorRulesSchema)) body: z.output<typeof sectorRulesSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.saveSectorRules(auth.user.id, body.rules, requestMeta(req)) };
  }

  @Get('fx')
  @RequirePermissions(P.BILLING_READ)
  async fx() {
    return { data: await this.billing.adminFx() };
  }

  @Patch('fx')
  @RequirePermissions(P.BILLING_MANAGE)
  async saveFx(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(fxSettingsSchema)) body: z.output<typeof fxSettingsSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.billing.saveFxOverrides(auth.user.id, body.overrides, requestMeta(req)),
    };
  }

  @Post('fx/refresh')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.BILLING_MANAGE)
  async refreshFx() {
    return { data: await this.billing.refreshFx() };
  }

  /** Asks the provider again about an unpaid order. */
  @Post('orders/:id/recheck')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ORDERS_VERIFY)
  async recheck(@Param('id', uuid) id: string) {
    return { data: await this.billing.recheck(id) };
  }

  @Get('orders')
  @RequirePermissions(P.BILLING_READ)
  async orders(
    @Query(new ZodPipe(adminOrdersQuerySchema)) query: z.output<typeof adminOrdersQuerySchema>,
  ) {
    return { data: await this.billing.adminOrders(query) };
  }

  @Get('orders/:id')
  @RequirePermissions(P.BILLING_READ)
  async order(@Param('id', uuid) id: string) {
    return { data: await this.billing.adminOrder(id) };
  }

  @Post('orders/:id/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ORDERS_VERIFY)
  async decide(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(adminOrderDecisionSchema)) body: z.output<typeof adminOrderDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.adminDecideOrder(auth.user.id, id, body, requestMeta(req)) };
  }

  @Post('orders/:id/refund')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.REFUNDS_ISSUE)
  async refund(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(refundSchema)) body: z.output<typeof refundSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.refund(auth.user.id, id, body, requestMeta(req)) };
  }

  @Get('organizations/:orgId')
  @RequirePermissions(P.BILLING_READ)
  async organization(@Param('orgId', uuid) orgId: string) {
    return { data: await this.billing.orgSummary(orgId) };
  }

  @Post('organizations/:orgId/wallet')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.BILLING_MANAGE)
  async adjust(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Body(new ZodPipe(walletAdjustSchema)) body: z.output<typeof walletAdjustSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.adjustWallet(auth.user.id, orgId, body, requestMeta(req)) };
  }

  @Post('organizations/:orgId/credits')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.BILLING_MANAGE)
  async grant(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Body(new ZodPipe(creditGrantSchema)) body: z.output<typeof creditGrantSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.billing.grantCredit(auth.user.id, orgId, body, requestMeta(req)) };
  }

  @Post('orders/expire')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.BILLING_MANAGE)
  async expire() {
    return { data: { cancelled: await this.billing.expireStale() } };
  }
}
