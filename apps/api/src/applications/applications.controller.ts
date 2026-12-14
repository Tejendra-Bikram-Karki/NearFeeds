import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { applySchema, paginationQuerySchema } from '@nearfeeds/validation';
import type { Response } from 'express';
import { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { ApplicationsService } from './applications.service';

const uuid = new ParseUUIDPipe();
const listQuery = paginationQuerySchema.extend({ cursor: z.uuid().optional() });

@ApiTags('Applications')
@Controller()
export class ApplicationsController {
  constructor(private readonly applications: ApplicationsService) {}

  /** Apply to a live job. 201 when sent, 200 when it was already sent. */
  @Post('jobs/:jobId/applications')
  async apply(
    @Auth() auth: AuthContext,
    @Param('jobId', uuid) jobId: string,
    @Body(new ZodPipe(applySchema)) body: z.output<typeof applySchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const result = await this.applications.apply(auth.user.id, jobId, body, requestMeta(req));
    res.status(result.created ? HttpStatus.CREATED : HttpStatus.OK);
    return { data: result.application };
  }

  /** My application for this job, or null. */
  @Get('jobs/:jobId/applications/mine')
  async mineForJob(@Auth() auth: AuthContext, @Param('jobId', uuid) jobId: string) {
    return { data: await this.applications.mineForJob(auth.user.id, jobId) };
  }

  @Get('me/applications')
  async list(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(listQuery)) query: z.output<typeof listQuery>,
  ) {
    return this.applications.listMine(auth.user.id, query.limit, query.cursor);
  }

  @Get('me/applications/:id')
  async get(@Auth() auth: AuthContext, @Param('id', uuid) id: string) {
    return { data: await this.applications.getMine(auth.user.id, id) };
  }

  @Post('me/applications/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  async withdraw(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.applications.withdraw(auth.user.id, id, requestMeta(req)) };
  }
}
