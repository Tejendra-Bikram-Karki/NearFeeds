import { Body, Controller, Get, HttpCode, HttpStatus, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { notificationsReadSchema, paginationQuerySchema } from '@nearfeeds/validation';
import { z } from 'zod';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { NotificationsService } from './notifications.service';

const listQuery = paginationQuerySchema.extend({ cursor: z.uuid().optional() });

/** The signed-in user's notifications. */
@ApiTags('Notifications')
@Controller('me/notifications')
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  async list(
    @Auth() auth: AuthContext,
    @Query(new ZodPipe(listQuery)) query: z.output<typeof listQuery>,
  ) {
    return this.notifications.list(auth.user.id, query.limit, query.cursor);
  }

  @Get('unread-count')
  async unread(@Auth() auth: AuthContext) {
    return { data: { unread: await this.notifications.unreadCount(auth.user.id) } };
  }

  @Post('read')
  @HttpCode(HttpStatus.OK)
  async read(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(notificationsReadSchema)) body: z.output<typeof notificationsReadSchema>,
  ) {
    return { data: { unread: await this.notifications.markRead(auth.user.id, body.ids) } };
  }
}
