import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

/** The nearby feed: posts, reactions, comments and reports. */
@Module({
  controllers: [FeedController],
  providers: [FeedService, RateLimitService],
})
export class FeedModule {}
