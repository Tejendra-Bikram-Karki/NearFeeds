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
import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import {
  applicationMoveSchema,
  applySchema,
  orgApplicationsQuerySchema,
  paginationQuerySchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { ApplicationsService } from './applications.service';
import { OrgApplicationsService } from './org-applications.service';

const uuid = new ParseUUIDPipe();
const listQuery = paginationQuerySchema.extend({ cursor: z.uuid().optional() });

@ApiTags('Applications')
@Controller()
export class ApplicationsController {
  constructor(
    private readonly applications: ApplicationsService,
    private readonly orgApplications: OrgApplicationsService,
  ) {}

  // --- Employer -------------------------------------------------------------------

  @Get('orgs/:orgId/applications')
  @RequireOrgPermissions(O.APPLICATIONS_READ)
  async orgList(
    @Param('orgId') orgId: string,
    @Query(new ZodPipe(orgApplicationsQuerySchema))
    query: z.output<typeof orgApplicationsQuerySchema>,
  ) {
    return this.orgApplications.list(orgId, query);
  }

  @Get('orgs/:orgId/applications/:id')
  @RequireOrgPermissions(O.APPLICATIONS_READ)
  async orgGet(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('id', uuid) id: string,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.orgApplications.get(orgId, id, auth.user.id, requestMeta(req)) };
  }

  @Get('orgs/:orgId/applications/:id/resume')
  @RequireOrgPermissions(O.APPLICATIONS_READ)
  async orgResume(@Param('orgId') orgId: string, @Param('id', uuid) id: string) {
    return { data: await this.orgApplications.resumeUrl(orgId, id) };
  }

  @Post('orgs/:orgId/applications/:id/move')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.APPLICATIONS_MANAGE)
  async orgMove(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(applicationMoveSchema)) body: z.output<typeof applicationMoveSchema>,
    @Req() req: AuthedRequest,
  ) {
    return {
      data: await this.orgApplications.move(orgId, id, body.status, auth.user.id, requestMeta(req)),
    };
  }

  // --- Candidate ------------------------------------------------------------------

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
