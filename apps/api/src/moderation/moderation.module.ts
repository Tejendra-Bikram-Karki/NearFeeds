import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { StorageService } from '../infrastructure/storage.service';
import { AdminListingsService } from './admin-listings.service';
import { AdminManageController } from './admin-manage.controller';
import { AdminManageService } from './admin-manage.service';
import { ModerationController, ReportsController } from './moderation.controller';
import { ReportsService } from './reports.service';

/** Reports from members, every staff action on jobs and listings, and the bulk manager. */
@Module({
  imports: [IdentityModule],
  controllers: [ReportsController, ModerationController, AdminManageController],
  providers: [AdminListingsService, AdminManageService, ReportsService, StorageService],
})
export class ModerationModule {}
