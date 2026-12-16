import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { AdminListingsService } from './admin-listings.service';
import { ModerationController, ReportsController } from './moderation.controller';
import { ReportsService } from './reports.service';

/** Reports from members and every staff action on jobs and listings. */
@Module({
  imports: [IdentityModule],
  controllers: [ReportsController, ModerationController],
  providers: [AdminListingsService, ReportsService],
})
export class ModerationModule {}
