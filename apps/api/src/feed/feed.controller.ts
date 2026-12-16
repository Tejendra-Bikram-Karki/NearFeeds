import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ForModule } from '../platform/module.guard';
import {
  commentCreateSchema,
  feedQuerySchema,
  postCreateSchema,
  postReportSchema,
  reactionSchema,
} from '@nearfeeds/validation';
import { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { FeedService } from './feed.service';

const uuid = new ParseUUIDPipe();
const commentsQuery = z.object({ after: z.uuid().optional() });

/** The nearby feed. Signed-in members only: posts name real people. */
@ApiTags('Feed')
@ForModule('feed')
@Controller('feed')
export class FeedController {
  constructor(private readonly feed: FeedService) {}

  @Get()
  list(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(feedQuerySchema)) query: z.output<typeof feedQuerySchema>,
  ) {
    return this.feed.list(auth.user.id, query);
  }

  @Post('posts')
  async create(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(postCreateSchema)) body: z.output<typeof postCreateSchema>,
  ) {
    return { data: await this.feed.create(auth.user, body) };
  }

  @Get('posts/:postId')
  async get(@Auth() auth: AuthContext, @Param('postId', uuid) postId: string) {
    return { data: await this.feed.get(auth.user.id, postId) };
  }

  @Delete('posts/:postId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async remove(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.feed.remove(auth.user, postId, requestMeta(req));
  }

  @Put('posts/:postId/reaction')
  async react(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Body(new ZodPipe(reactionSchema)) body: z.output<typeof reactionSchema>,
  ) {
    return { data: await this.feed.react(auth.user, postId, body.type) };
  }

  @Delete('posts/:postId/reaction')
  async unreact(@Auth() auth: AuthContext, @Param('postId', uuid) postId: string) {
    return { data: await this.feed.react(auth.user, postId, null) };
  }

  @Get('posts/:postId/comments')
  comments(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Query(new ZodPipe(commentsQuery)) query: z.output<typeof commentsQuery>,
  ) {
    return this.feed.comments(auth.user.id, postId, query.after);
  }

  @Post('posts/:postId/comments')
  async comment(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Body(new ZodPipe(commentCreateSchema)) body: z.output<typeof commentCreateSchema>,
  ) {
    return { data: await this.feed.addComment(auth.user, postId, body.body) };
  }

  @Delete('posts/:postId/comments/:commentId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async removeComment(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Param('commentId', uuid) commentId: string,
    @Req() req: AuthedRequest,
  ) {
    await this.feed.removeComment(auth.user, postId, commentId, requestMeta(req));
  }

  @Post('posts/:postId/report')
  @HttpCode(HttpStatus.NO_CONTENT)
  async report(
    @Auth() auth: AuthContext,
    @Param('postId', uuid) postId: string,
    @Body(new ZodPipe(postReportSchema)) body: z.output<typeof postReportSchema>,
    @Req() req: AuthedRequest,
  ) {
    await this.feed.report(auth.user, postId, body.reason, requestMeta(req));
  }
}
