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
import { PLATFORM_PERMISSIONS as P, type PlatformPermission } from '@nearfeeds/constants';
import {
  adminContentQuerySchema,
  adminListingActionSchema,
  adminListingEditSchema,
  adminReportsQuerySchema,
  contentReportSchema,
  reportDecisionSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { type AccessRequest, RequirePermissions } from '../access/permissions.guard';
import { RateLimitService } from '../common/rate-limit.service';
import { forbidden } from '../common/errors';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { AdminListingsService } from './admin-listings.service';
import { ReportsService } from './reports.service';

const uuid = new ParseUUIDPipe();

/** The extra permission some listing actions need on top of listings.moderate. */
const ACTION_PERMISSION: Partial<Record<string, PlatformPermission>> = {
  extend: P.LISTINGS_EDIT,
  promote: P.LISTINGS_EDIT,
  unpromote: P.LISTINGS_EDIT,
};

/** Members report jobs, listings, organizations, people, posts and reels. */
@ApiTags('Reports')
@Controller('reports')
export class ReportsController {
  constructor(
    private readonly reports: ReportsService,
    private readonly limits: RateLimitService,
  ) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async file(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(contentReportSchema)) body: z.output<typeof contentReportSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.limits.consume('report', auth.user.id, [20, 86_400]);
    return { data: await this.reports.file(auth.user.id, body, requestMeta(req)) };
  }
}

@ApiTags('Admin')
@Controller('admin')
export class ModerationController {
  constructor(
    private readonly listings: AdminListingsService,
    private readonly reports: ReportsService,
  ) {}

  @Get('content/counts')
  @RequirePermissions(P.LISTINGS_READ)
  async counts() {
    return { data: await this.listings.counts() };
  }

  /** Jobs (type=job) or business listings (type=listing) in any state. */
  @Get('content/:type')
  @RequirePermissions(P.LISTINGS_READ)
  async list(
    @Param('type') type: string,
    @Query(new ZodPipe(adminContentQuerySchema)) query: z.output<typeof adminContentQuerySchema>,
  ) {
    if (type !== 'job' && type !== 'listing') throw forbidden('Unknown content type.');
    return { data: await this.listings.list(type, query) };
  }

  @Get('content/item/:id')
  @RequirePermissions(P.LISTINGS_READ)
  async get(@Param('id', uuid) id: string) {
    return { data: await this.listings.get(id) };
  }

  @Post('content/item/:id/action')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.LISTINGS_MODERATE)
  async act(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(adminListingActionSchema)) body: z.output<typeof adminListingActionSchema>,
    @Req() req: AccessRequest,
  ) {
    const extra = ACTION_PERMISSION[body.action];
    if (extra && !req.platformAccess?.permissions.has(extra)) {
      throw forbidden('Your role cannot change dates or boosts.');
    }
    return { data: await this.listings.act(auth.user.id, id, body, requestMeta(req)) };
  }

  @Patch('content/item/:id')
  @RequirePermissions(P.LISTINGS_EDIT)
  async edit(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(adminListingEditSchema)) body: z.output<typeof adminListingEditSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.listings.edit(auth.user.id, id, body, requestMeta(req)) };
  }

  @Delete('content/item/:id')
  @RequirePermissions(P.LISTINGS_DELETE)
  async delete(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Query('reason') reason: string | undefined,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.listings.delete(
        auth.user.id,
        id,
        reason?.slice(0, 500) || undefined,
        requestMeta(req),
      ),
    };
  }

  @Get('reports')
  @RequirePermissions(P.REPORTS_READ)
  async listReports(
    @Query(new ZodPipe(adminReportsQuerySchema)) query: z.output<typeof adminReportsQuerySchema>,
  ) {
    return { data: await this.reports.list(query) };
  }

  @Post('reports/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.REPORTS_ACT)
  async decide(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(reportDecisionSchema)) body: z.output<typeof reportDecisionSchema>,
    @Req() req: AccessRequest,
  ) {
    if (body.action === 'suspend_owner' && !req.platformAccess?.permissions.has(P.USERS_MANAGE)) {
      throw forbidden('Suspending an owner needs the manage users permission.');
    }
    return { data: await this.reports.decide(auth.user.id, body, requestMeta(req)) };
  }
}
