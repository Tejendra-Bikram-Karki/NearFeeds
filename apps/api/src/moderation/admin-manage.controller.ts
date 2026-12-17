import {
  Body,
  Controller,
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
import { MANAGE_TYPES, type ManageType } from '@nearfeeds/constants';
import {
  adminBulkActionSchema,
  adminManageEditSchema,
  adminManageQuerySchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { RequireSuperAdmin } from '../access/permissions.guard';
import { notFound } from '../common/errors';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { AdminManageService } from './admin-manage.service';

const manageType = (type: string): ManageType => {
  if (!(MANAGE_TYPES as readonly string[]).includes(type)) throw notFound('Unknown content type.');
  return type as ManageType;
};

/** Super Admin only: list, edit and act in bulk on jobs, listings, posts, walkers and reels. */
@ApiTags('Admin')
@Controller('admin/manage')
@RequireSuperAdmin()
export class AdminManageController {
  constructor(private readonly manage: AdminManageService) {}

  @Get(':type')
  async list(
    @Param('type') type: string,
    @Query(new ZodPipe(adminManageQuerySchema)) query: z.output<typeof adminManageQuerySchema>,
  ) {
    const page = await this.manage.list(manageType(type), query);
    return { data: page.rows, meta: { nextCursor: page.nextCursor } };
  }

  @Post(':type/bulk')
  @HttpCode(HttpStatus.OK)
  async bulk(
    @Auth() auth: AuthContext,
    @Param('type') type: string,
    @Body(new ZodPipe(adminBulkActionSchema)) body: z.output<typeof adminBulkActionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.manage.bulk(auth.user.id, manageType(type), body, requestMeta(req)) };
  }

  @Patch(':type/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async edit(
    @Auth() auth: AuthContext,
    @Param('type') type: string,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body(new ZodPipe(adminManageEditSchema)) body: z.output<typeof adminManageEditSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.manage.edit(auth.user.id, manageType(type), id, body.text, requestMeta(req));
  }
}
