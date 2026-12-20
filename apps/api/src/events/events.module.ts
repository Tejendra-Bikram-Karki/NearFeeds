import { Module } from '@nestjs/common';
import { RateLimitService } from '../common/rate-limit.service';
import { IdentityModule } from '../identity/identity.module';
import { StorageService } from '../infrastructure/storage.service';
import { OrgAccessService } from '../organizations/org-access.service';
import { AdminEventsController, EventsController, MyOrdersController } from './events.controller';
import { EventsService } from './events.service';

/** Events on Explore: hosting, review, sign-ups with a form, and Excel exports. */
@Module({
  imports: [IdentityModule],
  controllers: [EventsController, MyOrdersController, AdminEventsController],
  providers: [EventsService, RateLimitService, StorageService, OrgAccessService],
})
export class EventsModule {}
