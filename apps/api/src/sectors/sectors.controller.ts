import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  type SectorCreateInput,
  type SectorUpdateInput,
  categoryCreateSchema,
  categoryUpdateSchema,
  sectorCreateSchema,
  sectorUpdateSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { type AccessRequest, RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { SectorsService } from './sectors.service';

@ApiTags('Sectors')
@Controller()
export class SectorsController {
  constructor(private readonly sectors: SectorsService) {}

  /** Sectors that are open, for navigation. */
  @Public()
  @Get('sectors')
  async list() {
    return { data: await this.sectors.active() };
  }

  @Public()
  @Get('sectors/:slug')
  async get(@Param('slug') slug: string) {
    return { data: await this.sectors.publicSector(slug.toLowerCase()) };
  }

  @Get('admin/sectors')
  @RequirePermissions(P.TAXONOMY_READ)
  async adminList() {
    return { data: await this.sectors.adminList() };
  }

  @Patch('admin/sectors/:slug')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async update(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Body(new ZodPipe(sectorUpdateSchema)) body: SectorUpdateInput,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.sectors.update(slug.toLowerCase(), body, auth.user.id, requestMeta(req)),
    };
  }

  @Get('admin/sectors/:slug')
  @RequirePermissions(P.TAXONOMY_READ)
  async adminGet(@Param('slug') slug: string) {
    return { data: await this.sectors.adminGet(slug.toLowerCase()) };
  }

  @Post('admin/sectors')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async create(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(sectorCreateSchema)) body: SectorCreateInput,
    @Req() req: AccessRequest,
  ) {
    return { data: await this.sectors.create(body, auth.user.id, requestMeta(req)) };
  }

  @Delete('admin/sectors/:slug')
  @HttpCode(204)
  @RequirePermissions(P.SETTINGS_MANAGE)
  async remove(@Auth() auth: AuthContext, @Param('slug') slug: string, @Req() req: AccessRequest) {
    await this.sectors.remove(slug.toLowerCase(), auth.user.id, requestMeta(req));
  }

  @Post('admin/sectors/:slug/categories')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async addCategory(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Body(new ZodPipe(categoryCreateSchema)) body: z.output<typeof categoryCreateSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.sectors.addCategory(
        slug.toLowerCase(),
        body,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  @Patch('admin/sectors/:slug/categories/:categoryId')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async updateCategory(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Body(new ZodPipe(categoryUpdateSchema)) body: z.output<typeof categoryUpdateSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.sectors.updateCategory(
        slug.toLowerCase(),
        categoryId,
        body,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  @Delete('admin/sectors/:slug/categories/:categoryId')
  @RequirePermissions(P.SETTINGS_MANAGE)
  async removeCategory(
    @Auth() auth: AuthContext,
    @Param('slug') slug: string,
    @Param('categoryId', ParseUUIDPipe) categoryId: string,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.sectors.removeCategory(
        slug.toLowerCase(),
        categoryId,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }
}
