import { Global, Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { CmsController, PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { SettingsService } from './settings.service';

/** Platform settings, feature flags and CMS pages. SettingsService is global. */
@Global()
@Module({
  imports: [IdentityModule],
  controllers: [PlatformAdminController, CmsController],
  providers: [SettingsService, PlatformAdminService],
  exports: [SettingsService],
})
export class PlatformModule {}
