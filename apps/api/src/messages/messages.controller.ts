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
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ForModule } from '../platform/module.guard';
import {
  blockSchema,
  conversationListSchema,
  conversationStartSchema,
  messageSendSchema,
  messagesQuerySchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { MessagesService } from './messages.service';

const id = () => new ParseUUIDPipe();

@ApiTags('Messages')
@Controller('me')
export class MessagesController {
  constructor(private readonly messages: MessagesService) {}

  @Get('conversations')
  @ForModule('messages')
  async list(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(conversationListSchema)) q: z.output<typeof conversationListSchema>,
  ) {
    return { data: await this.messages.list(auth.user.id, q.box) };
  }

  @Get('conversations/unread-count')
  async unread(@Auth() auth: AuthContext) {
    return { data: { count: await this.messages.unreadCount(auth.user.id) } };
  }

  @Get('conversations/with/:userId')
  @ForModule('messages')
  async with(@Auth() auth: AuthContext, @Param('userId', id()) userId: string) {
    return { data: await this.messages.with(auth.user, userId) };
  }

  @Post('conversations')
  @ForModule('messages')
  async start(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(conversationStartSchema)) body: z.output<typeof conversationStartSchema>,
  ) {
    return { data: await this.messages.start(auth.user, body.userId, body.body) };
  }

  @Get('conversations/:conversationId/messages')
  @ForModule('messages')
  read(
    @Auth() auth: AuthContext,
    @Param('conversationId', id()) conversationId: string,
    @Query(new ZodPipe(messagesQuerySchema)) q: z.output<typeof messagesQuerySchema>,
  ) {
    return this.messages.messages(auth.user.id, conversationId, q);
  }

  @Post('conversations/:conversationId/messages')
  @ForModule('messages')
  async send(
    @Auth() auth: AuthContext,
    @Param('conversationId', id()) conversationId: string,
    @Body(new ZodPipe(messageSendSchema)) body: z.output<typeof messageSendSchema>,
  ) {
    return { data: await this.messages.send(auth.user, conversationId, body.body) };
  }

  @Post('blocks')
  @HttpCode(HttpStatus.NO_CONTENT)
  async block(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(blockSchema)) body: z.output<typeof blockSchema>,
  ) {
    await this.messages.block(auth.user.id, body.userId);
  }

  @Delete('blocks/:userId')
  @HttpCode(HttpStatus.NO_CONTENT)
  async unblock(@Auth() auth: AuthContext, @Param('userId', id()) userId: string) {
    await this.messages.unblock(auth.user.id, userId);
  }
}
