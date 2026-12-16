import { Controller, Get, Header } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../identity/decorators';
import { SettingsService } from './settings.service';

/** What the web app needs to know about the platform before it draws a page. */
@ApiTags('Platform')
@Controller('platform')
export class PlatformController {
  constructor(private readonly settings: SettingsService) {}

  @Public()
  @Get('config')
  @Header('cache-control', 'no-store')
  async config() {
    return { data: await this.settings.publicConfig() };
  }
}
