import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { cmsPageSchema, featureFlagUpdateSchema, settingUpdateSchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { forbidden } from '../common/errors';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { RequirePermissions } from '../access/permissions.guard';
import { PlatformAdminService } from './platform-admin.service';

const key = (v: string) => v.slice(0, 128);

@ApiTags('Admin')
@Controller('admin')
export class PlatformAdminController {
  constructor(private readonly platform: PlatformAdminService) {}

  @Get('settings')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async settings() {
    return { data: await this.platform.listSettings() };
  }

  /** Billing switches need billing.activate as well as settings.manage. */
  @Patch('settings/:key')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async updateSetting(
    @Auth() auth: AuthContext,
    @Param('key') k: string,
    @Body(new ZodPipe(settingUpdateSchema)) body: z.output<typeof settingUpdateSchema>,
    @Req() req: AuthedRequest & { platformAccess?: { permissions: Set<string> } },
  ) {
    const settingKey = key(k);
    if (
      (settingKey.startsWith('billing.') || settingKey === 'listings.premium_enabled') &&
      !req.platformAccess?.permissions.has(P.BILLING_ACTIVATE)
    ) {
      throw forbidden('Changing billing settings needs the billing activation permission.');
    }
    return {
      data: await this.platform.updateSetting(auth.user.id, settingKey, body, requestMeta(req)),
    };
  }

  @Get('feature-flags')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async flags() {
    return { data: await this.platform.listFlags() };
  }

  @Patch('feature-flags/:key')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async updateFlag(
    @Auth() auth: AuthContext,
    @Param('key') k: string,
    @Body(new ZodPipe(featureFlagUpdateSchema)) body: z.output<typeof featureFlagUpdateSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.platform.updateFlag(auth.user.id, key(k), body.enabled, requestMeta(req)),
    };
  }

  @Get('pages')
  @RequirePermissions(P.CONTENT_MANAGE)
  async pages() {
    return { data: await this.platform.listPages(true) };
  }

  @Post('pages')
  @RequirePermissions(P.CONTENT_MANAGE)
  async createPage(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(cmsPageSchema)) body: z.output<typeof cmsPageSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.platform.savePage(auth.user.id, null, body, requestMeta(req)) };
  }

  @Put('pages/:slug')
  @RequirePermissions(P.CONTENT_MANAGE)
  async savePage(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Body(new ZodPipe(cmsPageSchema)) body: z.output<typeof cmsPageSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.platform.savePage(auth.user.id, slug.slice(0, 80), body, requestMeta(req)),
    };
  }

  @Delete('pages/:slug')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.CONTENT_MANAGE)
  async deletePage(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Req() req: AuthedRequest,
  ) {
    await this.platform.deletePage(auth.user.id, slug.slice(0, 80), requestMeta(req));
  }
}

/** Public CMS pages (About, Terms, Privacy...). */
@ApiTags('Pages')
@Controller('pages')
export class CmsController {
  constructor(private readonly platform: PlatformAdminService) {}

  @Public()
  @Get()
  async list() {
    return { data: await this.platform.listPages(false) };
  }

  @Public()
  @Get(':slug')
  async page(@Param('slug') slug: string) {
    return { data: await this.platform.publicPage(slug.slice(0, 80)) };
  }
}
