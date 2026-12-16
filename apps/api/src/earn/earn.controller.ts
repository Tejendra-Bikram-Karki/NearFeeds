import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ORGANIZATION_PERMISSIONS as O, PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  adminAdActionSchema,
  adCreateSchema,
  adminAdDecisionSchema,
  adminAdsQuerySchema,
  adminPointsAdjustSchema,
  adminReelDecisionSchema,
  adStatusSchema,
  reelCommentSchema,
  reelCommentsQuerySchema,
  reelCreateSchema,
  reelFeedSchema,
  reelReportSchema,
  reelShareSchema,
  reelViewCompleteSchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { RequireOrgPermissions } from '../organizations/org-permissions.guard';
import { EarnService } from './earn.service';

const uuid = new ParseUUIDPipe();

/** Earn for members. Every route is 404 until an admin opens the sector. */
@ApiTags('Earn')
@Controller('earn')
export class EarnController {
  constructor(private readonly earn: EarnService) {}

  @Get('reels')
  async feed(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(reelFeedSchema)) query: z.output<typeof reelFeedSchema>,
  ) {
    await this.earn.requireOpen();
    return this.earn.feed(auth.user, query.cursor, query.order);
  }

  @Post('reels')
  async create(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(reelCreateSchema)) body: z.output<typeof reelCreateSchema>,
  ) {
    await this.earn.requireOpen();
    return { data: await this.earn.create(auth.user, body) };
  }

  @Get('me')
  async mine(@Auth() auth: AuthContext) {
    await this.earn.requireOpen();
    return { data: await this.earn.mine(auth.user) };
  }

  @Get('points')
  async points(@Auth() auth: AuthContext) {
    await this.earn.requireOpen();
    return { data: await this.earn.points(auth.user) };
  }

  @Get('reels/:reelId')
  async one(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.one(auth.user, reelId) };
  }

  /** The video: redirects to a short-lived signed URL the player can stream. */
  @Get('reels/:reelId/video')
  @Header('cache-control', 'private, max-age=300')
  async video(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Res() res: Response,
  ) {
    await this.earn.requireOpen();
    res.redirect(302, await this.earn.videoUrl(auth.user, reelId));
  }

  @Delete('reels/:reelId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.remove(auth.user, reelId);
  }

  @Post('reels/:reelId/like')
  @HttpCode(HttpStatus.OK)
  async like(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.like(auth.user, reelId, true) };
  }

  @Delete('reels/:reelId/like')
  async unlike(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.like(auth.user, reelId, false) };
  }

  @Post('reels/:reelId/repost')
  @HttpCode(HttpStatus.OK)
  async repost(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.repost(auth.user, reelId, true) };
  }

  @Delete('reels/:reelId/repost')
  async unrepost(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.repost(auth.user, reelId, false) };
  }

  @Get('reels/:reelId/comments')
  async comments(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Query(new ZodPipe(reelCommentsQuerySchema)) query: z.output<typeof reelCommentsQuerySchema>,
  ) {
    await this.earn.requireOpen();
    return this.earn.comments(auth.user, reelId, query.before);
  }

  @Post('reels/:reelId/comments')
  async comment(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Body(new ZodPipe(reelCommentSchema)) body: z.output<typeof reelCommentSchema>,
  ) {
    await this.earn.requireOpen();
    return { data: await this.earn.comment(auth.user, reelId, body.body) };
  }

  @Delete('comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async deleteComment(@Auth() auth: AuthContext, @Param('commentId', uuid) commentId: string) {
    await this.earn.deleteComment(auth.user, commentId);
  }

  @Post('reels/:reelId/share')
  @HttpCode(HttpStatus.OK)
  async share(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Body(new ZodPipe(reelShareSchema)) body: z.output<typeof reelShareSchema>,
  ) {
    await this.earn.requireOpen();
    return { data: await this.earn.share(auth.user, reelId, body) };
  }

  @Post('reels/:reelId/views')
  async startView(@Auth() auth: AuthContext, @Param('reelId', uuid) reelId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.startView(auth.user, reelId) };
  }

  @Post('views/:viewId/complete')
  @HttpCode(HttpStatus.OK)
  async completeView(
    @Auth() auth: AuthContext,
    @Param('viewId', uuid) viewId: string,
    @Body(new ZodPipe(reelViewCompleteSchema)) body: z.output<typeof reelViewCompleteSchema>,
  ) {
    await this.earn.requireOpen();
    return { data: await this.earn.completeView(auth.user, viewId, body.watchedMs) };
  }

  /** Reports keep working even if the sector is switched off. */
  @Post('reels/:reelId/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Body(new ZodPipe(reelReportSchema)) body: z.output<typeof reelReportSchema>,
  ) {
    await this.earn.report(auth.user, reelId, body);
  }
}

/** An organization's sponsored reels. Reading needs the profile; changes need profile management. */
@ApiTags('Earn')
@Controller('orgs/:orgId/ads')
export class OrgAdsController {
  constructor(private readonly earn: EarnService) {}

  @Get()
  @RequireOrgPermissions(O.PROFILE_READ)
  async list(@Param('orgId', uuid) orgId: string) {
    await this.earn.requireOpen();
    return { data: await this.earn.orgAds(orgId) };
  }

  @Post()
  @RequireOrgPermissions(O.PROFILE_MANAGE)
  async create(
    @Auth() auth: AuthContext,
    @Param('orgId', uuid) orgId: string,
    @Body(new ZodPipe(adCreateSchema)) body: z.output<typeof adCreateSchema>,
  ) {
    await this.earn.requireOpen();
    return { data: await this.earn.createAd(auth.user, orgId, body) };
  }

  @Patch(':adId')
  @RequireOrgPermissions(O.PROFILE_MANAGE)
  async status(
    @Param('orgId', uuid) orgId: string,
    @Param('adId', uuid) adId: string,
    @Body(new ZodPipe(adStatusSchema)) body: z.output<typeof adStatusSchema>,
  ) {
    return { data: await this.earn.setAdStatus(orgId, adId, body.status) };
  }
}

@ApiTags('Admin')
@Controller('admin/earn')
export class EarnModerationController {
  constructor(private readonly earn: EarnService) {}

  @Get('ads')
  @RequirePermissions(P.REPORTS_READ)
  async ads(@Query(new ZodPipe(adminAdsQuerySchema)) query: z.output<typeof adminAdsQuerySchema>) {
    return { data: await this.earn.adminAds(query.status) };
  }

  @Post('ads/:adId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.REPORTS_ACT)
  async decideAd(
    @Auth() auth: AuthContext,
    @Param('adId', uuid) adId: string,
    @Body(new ZodPipe(adminAdDecisionSchema)) body: z.output<typeof adminAdDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.earn.decideAd(auth.user.id, adId, body, requestMeta(req)) };
  }

  @Get('ads-counts')
  @RequirePermissions(P.REPORTS_READ)
  async adCounts() {
    return { data: await this.earn.adminAdCounts() };
  }

  @Post('ads/:adId/action')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ADS_MANAGE)
  async adAction(
    @Auth() auth: AuthContext,
    @Param('adId', uuid) adId: string,
    @Body(new ZodPipe(adminAdActionSchema)) body: z.output<typeof adminAdActionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.earn.adminAdAction(auth.user.id, adId, body, requestMeta(req)) };
  }

  @Get('reports')
  @RequirePermissions(P.REPORTS_READ)
  async reports() {
    return { data: await this.earn.adminReports() };
  }

  @Post('reels/:reelId/decision')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.REPORTS_ACT)
  async decideReel(
    @Auth() auth: AuthContext,
    @Param('reelId', uuid) reelId: string,
    @Body(new ZodPipe(adminReelDecisionSchema)) body: z.output<typeof adminReelDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.earn.decideReel(auth.user.id, reelId, body, requestMeta(req)) };
  }

  @Post('users/:userId/points')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.BILLING_MANAGE)
  async adjust(
    @Auth() auth: AuthContext,
    @Param('userId', uuid) userId: string,
    @Body(new ZodPipe(adminPointsAdjustSchema)) body: z.output<typeof adminPointsAdjustSchema>,
    @Req() req: AuthedRequest,
  ) {
    return { data: await this.earn.adjustPoints(auth.user.id, userId, body, requestMeta(req)) };
  }
}
