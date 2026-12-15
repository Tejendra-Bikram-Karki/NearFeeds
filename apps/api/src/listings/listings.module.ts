import { Module } from '@nestjs/common';
import { LocationService } from '../geo/location.service';
import { IdentityModule } from '../identity/identity.module';
import { StorageService } from '../infrastructure/storage.service';
import { OrgAccessService } from '../organizations/org-access.service';
import { ListingsController } from './listings.controller';
import { ListingsService } from './listings.service';
import { PlaceImportService } from './place-import.service';

/** Places, offers and tours that businesses list in the open sectors. */
@Module({
  imports: [IdentityModule],
  controllers: [ListingsController],
  providers: [
    ListingsService,
    PlaceImportService,
    StorageService,
    OrgAccessService,
    LocationService,
  ],
})
export class ListingsModule {}
