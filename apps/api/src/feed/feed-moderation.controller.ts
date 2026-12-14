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
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { postDecisionSchema, postReportsQuerySchema } from '@nearfeeds/validation';
import type { z } from 'zod';
import { RequirePermissions } from '../access/permissions.guard';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { FeedModerationService } from './feed-moderation.service';

@ApiTags('Admin')
@Controller('admin/feed')
export class FeedModerationController {
  constructor(private readonly moderation: FeedModerationService) {}

  @Get('reports')
  @RequirePermissions(P.REPORTS_READ)
  async reports(
    @Query(new ZodPipe(postReportsQuerySchema)) query: z.output<typeof postReportsQuerySchema>,
  ) {
    return { data: await this.moderation.list(query.status) };
  }

  @Post('posts/:postId/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.REPORTS_ACT)
  async decide(
    @Auth() auth: AuthContext,
    @Param('postId', new ParseUUIDPipe()) postId: string,
    @Body(new ZodPipe(postDecisionSchema)) body: z.output<typeof postDecisionSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.moderation.decide(auth.user.id, postId, body, requestMeta(req));
  }
}
