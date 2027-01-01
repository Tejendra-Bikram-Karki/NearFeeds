import { Body, Controller, Get, HttpCode, Post, Put, Req } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { type JobImportConfig, jobImportConfigSchema } from '@nearfeeds/validation';
import { RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { JobImportService } from './job-import.service';

/** Jobs brought in from other sites: start, stop, schedule and sources. */
@ApiTags('Admin')
@Controller('admin/job-import')
@RequirePermissions(P.SETTINGS_MANAGE)
export class JobImportController {
  constructor(private readonly imports: JobImportService) {}

  @Get()
  async get() {
    return { data: await this.imports.get() };
  }

  @Put()
  async save(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(jobImportConfigSchema)) body: JobImportConfig,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.imports.save(auth.user.id, body, requestMeta(req)) };
  }

  @Post('run')
  @HttpCode(200)
  async run() {
    return { data: await this.imports.runNow() };
  }

  @Post('clear')
  @HttpCode(200)
  async clear(@Auth() auth: AuthContext, @Req() req: AuthedRequest) {
    return { data: await this.imports.clear(auth.user.id, requestMeta(req)) };
  }
}
