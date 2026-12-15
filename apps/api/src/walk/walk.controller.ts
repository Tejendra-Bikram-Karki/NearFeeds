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
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  adminWalkDecisionSchema,
  adminWalkReportsQuerySchema,
  walkBlockSchema,
  walkInviteActionSchema,
  walkInviteSchema,
  walkNearbySchema,
  walkProfileSchema,
  walkReportSchema,
  walkStatusSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { WalkService } from './walk.service';

const uuid = new ParseUUIDPipe();

/** Walk Together for members. Every route is 404 until an admin opens the sector. */
@ApiTags('Walk Together')
@Controller('walk')
export class WalkController {
  constructor(private readonly walk: WalkService) {}

  @Get('me')
  async me(@Auth() auth: AuthContext) {
    await this.walk.requireOpen();
    return { data: await this.walk.me(auth.user.id) };
  }

  @Put('me')
  async save(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(walkProfileSchema)) body: z.output<typeof walkProfileSchema>,
  ) {
    await this.walk.requireOpen();
    return { data: await this.walk.save(auth.user, body) };
  }

  @Patch('me/status')
  async status(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(walkStatusSchema)) body: z.output<typeof walkStatusSchema>,
  ) {
    await this.walk.requireOpen();
    return { data: await this.walk.setStatus(auth.user.id, body.status) };
  }

  @Delete('me')
  @HttpCode(HttpStatus.NO_CONTENT)
  async leave(@Auth() auth: AuthContext) {
    await this.walk.requireOpen();
    await this.walk.leave(auth.user.id);
  }

  @Get('nearby')
  async nearby(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(walkNearbySchema)) query: z.output<typeof walkNearbySchema>,
  ) {
    await this.walk.requireOpen();
    return this.walk.nearby(auth.user.id, query);
  }

  @Get('invites')
  async invites(@Auth() auth: AuthContext) {
    await this.walk.requireOpen();
    return { data: await this.walk.invites(auth.user.id) };
  }

  @Post('invites')
  async invite(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(walkInviteSchema)) body: z.output<typeof walkInviteSchema>,
  ) {
    await this.walk.requireOpen();
    return { data: await this.walk.invite(auth.user, body.walkerId, body.message) };
  }

  @Post('invites/:inviteId')
  @HttpCode(HttpStatus.OK)
  async respond(
    @Auth() auth: AuthContext,
    @Param('inviteId', uuid) inviteId: string,
    @Body(new ZodPipe(walkInviteActionSchema)) body: z.output<typeof walkInviteActionSchema>,
  ) {
    await this.walk.requireOpen();
    return { data: await this.walk.respond(auth.user, inviteId, body.action) };
  }

  @Post('blocks')
  @HttpCode(HttpStatus.NO_CONTENT)
  async block(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(walkBlockSchema)) body: z.output<typeof walkBlockSchema>,
  ) {
    await this.walk.block(auth.user.id, body.walkerId);
  }

  /** Reports and blocks keep working even if the sector is switched off. */
  @Post('reports')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(walkReportSchema)) body: z.output<typeof walkReportSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.walk.report(auth.user.id, body, requestMeta(req));
  }
}

@ApiTags('Admin')
@Controller('admin/walk')
export class WalkModerationController {
  constructor(private readonly walk: WalkService) {}

  @Get('reports')
  @RequirePermissions(P.REPORTS_READ)
  async reports(
    @Query(new ZodPipe(adminWalkReportsQuerySchema))
    query: z.output<typeof adminWalkReportsQuerySchema>,
  ) {
    return { data: await this.walk.adminReports(query.status) };
  }

  @Post('walkers/:userId/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.REPORTS_ACT)
  async decide(
    @Auth() auth: AuthContext,
    @Param('userId', uuid) userId: string,
    @Body(new ZodPipe(adminWalkDecisionSchema)) body: z.output<typeof adminWalkDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.walk.adminDecide(auth.user.id, userId, body, requestMeta(req));
  }
}
