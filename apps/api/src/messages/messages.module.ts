import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { MessagesController } from './messages.controller';
import { MessagesService } from './messages.service';

/** Direct messages between two people, message requests and blocking. */
@Module({
  controllers: [MessagesController],
  providers: [MessagesService, RateLimitService],
  exports: [MessagesService],
})
export class MessagesModule {}
