import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { StorageService } from '../infrastructure/storage.service';
import { OrgAccessService } from '../organizations/org-access.service';
import { ListingsController } from './listings.controller';
import { ListingsService } from './listings.service';

/** Places, offers and tours that businesses list in the open sectors. */
@Module({
  imports: [IdentityModule],
  controllers: [ListingsController],
  providers: [ListingsService, StorageService, OrgAccessService],
})
export class ListingsModule {}
