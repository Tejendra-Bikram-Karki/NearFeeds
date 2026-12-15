import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { WalkController, WalkModerationController } from './walk.controller';
import { WalkService } from './walk.service';

/** Walk Together: adults find walking partners nearby, with safety built in. */
@Module({
  controllers: [WalkController, WalkModerationController],
  providers: [WalkService, RateLimitService],
})
export class WalkModule {}
