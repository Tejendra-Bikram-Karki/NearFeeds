import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { IdentityModule } from '../identity/identity.module';
import { StorageService } from '../infrastructure/storage.service';
import { MessagesModule } from '../messages/messages.module';
import { EarnController, EarnModerationController, OrgAdsController } from './earn.controller';
import { EarnService } from './earn.service';

/** Earn: short videos, sponsored reels and in-app points. */
@Module({
  imports: [IdentityModule, MessagesModule],
  controllers: [EarnController, OrgAdsController, EarnModerationController],
  providers: [EarnService, RateLimitService, StorageService],
})
export class EarnModule {}
