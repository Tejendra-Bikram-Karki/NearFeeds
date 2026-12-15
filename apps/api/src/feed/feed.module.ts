import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { StorageService } from '../infrastructure/storage.service';
import { FeedModerationController } from './feed-moderation.controller';
import { FeedModerationService } from './feed-moderation.service';
import { FeedController } from './feed.controller';
import { FeedService } from './feed.service';

/** The nearby feed: posts, reactions, comments and reports. */
@Module({
  controllers: [FeedController, FeedModerationController],
  providers: [FeedService, FeedModerationService, RateLimitService, StorageService],
})
export class FeedModule {}
