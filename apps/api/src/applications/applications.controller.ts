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
  applicationAssignSchema,
  applicationMoveSchema,
  applicationNoteSchema,
  applySchema,
  type InterviewScheduleInput,
  type InterviewUpdateInput,
  interviewScheduleSchema,
  interviewUpdateSchema,
  orgApplicationsQuerySchema,
  paginationQuerySchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { type OrgRequest, RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { AiReviewService } from './ai-review.service';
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
    private readonly aiReviews: AiReviewService,
  ) {}

  // --- Employer -------------------------------------------------------------------

  @Get('orgs/:orgId/applications')
  @RequireOrgPermissions()
  async orgList(
    @Req() req: OrgRequest,
    @Query(new ZodPipe(orgApplicationsQuerySchema))
    query: z.output<typeof orgApplicationsQuerySchema>,
  ) {
    return this.orgApplications.list(req.orgAccess!, query);
  }

  /** Teammates an application can be handed to or who can run an interview. */
  @Get('orgs/:orgId/applications/assignees')
  @RequireOrgPermissions()
  async orgAssignees(@Req() req: OrgRequest) {
    return { data: await this.orgApplications.assignees(req.orgAccess!) };
  }

  @Get('orgs/:orgId/applications/:id')
  @RequireOrgPermissions()
  async orgGet(@Auth() auth: AuthContext, @Param('id', uuid) id: string, @Req() req: OrgRequest) {
    return {
      data: await this.orgApplications.get(req.orgAccess!, id, auth.user.id, requestMeta(req)),
    };
  }

  /** Runs (or re-runs) the AI evaluation on anonymised data and stores it. */
  @Post('orgs/:orgId/applications/:id/ai-review')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async orgAiReview(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.aiReviews.evaluate(req.orgAccess!, id, auth.user.id, requestMeta(req)),
    };
  }

  @Get('orgs/:orgId/applications/:id/resume')
  @RequireOrgPermissions()
  async orgResume(@Param('id', uuid) id: string, @Req() req: OrgRequest) {
    return { data: await this.orgApplications.resumeUrl(req.orgAccess!, id) };
  }

  @Post('orgs/:orgId/applications/:id/move')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.APPLICATIONS_MANAGE)
  async orgMove(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(applicationMoveSchema)) body: z.output<typeof applicationMoveSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgApplications.move(
        req.orgAccess!,
        id,
        body,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  /** Hand the application to a teammate. The service checks who may do this. */
  @Post('orgs/:orgId/applications/:id/assign')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async orgAssign(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(applicationAssignSchema)) body: z.output<typeof applicationAssignSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgApplications.assign(
        req.orgAccess!,
        id,
        body,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  @Post('orgs/:orgId/applications/:id/notes')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.NOTES_MANAGE)
  async orgNote(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(applicationNoteSchema)) body: z.output<typeof applicationNoteSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgApplications.addNote(
        req.orgAccess!,
        id,
        body.note,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  @Post('orgs/:orgId/applications/:id/interviews')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions(O.INTERVIEWS_SCHEDULE)
  async orgSchedule(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(interviewScheduleSchema)) body: InterviewScheduleInput,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgApplications.scheduleInterview(
        req.orgAccess!,
        id,
        body,
        auth.user.id,
        requestMeta(req),
      ),
    };
  }

  /** Record feedback on an interview, or cancel it. The service checks who may do this. */
  @Post('orgs/:orgId/applications/:id/interviews/:interviewId')
  @HttpCode(HttpStatus.OK)
  @RequireOrgPermissions()
  async orgInterviewUpdate(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Param('interviewId', uuid) interviewId: string,
    @Body(new ZodPipe(interviewUpdateSchema)) body: InterviewUpdateInput,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgApplications.updateInterview(
        req.orgAccess!,
        id,
        interviewId,
        body,
        auth.user.id,
        requestMeta(req),
      ),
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
