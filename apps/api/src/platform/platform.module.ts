import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { IdentityModule } from '../identity/identity.module';
import { CmsController, PlatformAdminController } from './platform-admin.controller';
import { PlatformAdminService } from './platform-admin.service';
import { ModuleGuard } from './module.guard';
import { PlatformController } from './platform.controller';
import { SettingsService } from './settings.service';

/**
 * Platform settings, feature flags, module switches and CMS pages.
 * SettingsService is global.
 */
@Global()
@Module({
  imports: [IdentityModule],
  controllers: [PlatformAdminController, CmsController, PlatformController],
  providers: [SettingsService, PlatformAdminService, { provide: APP_GUARD, useClass: ModuleGuard }],
  exports: [SettingsService],
})
export class PlatformModule {}
