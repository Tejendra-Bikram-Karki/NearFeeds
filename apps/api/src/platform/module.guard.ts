import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, MODULE_INFO, type PlatformModule } from '@nearfeeds/constants';
import { ProblemException } from '../common/problem-details';
import { SettingsService } from './settings.service';

const MODULE_KEY = 'nf:platformModule';

/** The route belongs to a part of NearFeeds that admins can switch off. */
export const ForModule = (module: PlatformModule): MethodDecorator & ClassDecorator =>
  SetMetadata(MODULE_KEY, module);

/**
 * Global guard: answers 403 MODULE_DISABLED for routes of a switched-off part
 * (feed, earn, walk, messages, explore). Admin routes carry no module, so staff
 * can still moderate and switch it back on.
 */
@Injectable()
export class ModuleGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly settings: SettingsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const module = this.reflector.getAllAndOverride<PlatformModule | undefined>(MODULE_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!module || (await this.settings.moduleEnabled(module))) return true;
    throw new ProblemException(
      HttpStatus.FORBIDDEN,
      ERROR_CODES.MODULE_DISABLED,
      `${MODULE_INFO[module].label} is switched off for now.`,
    );
  }
}
