import { Body, Controller, Get, Param, Patch, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { type SectorUpdateInput, sectorUpdateSchema } from '@nearfeeds/validation';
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
}
