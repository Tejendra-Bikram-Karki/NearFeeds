import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, PLATFORM_ROLES, type PlatformPermission } from '@nearfeeds/constants';
import { ProblemException } from '../common/problem-details';
import type { AuthedRequest } from '../identity/auth.types';
import { AccessService, type PlatformAccess } from './access.service';

const REQUIRED_PERMISSIONS = 'nf:requiredPermissions';

/** The route needs every listed platform permission. */
export const RequirePermissions = (
  ...permissions: PlatformPermission[]
): MethodDecorator & ClassDecorator => SetMetadata(REQUIRED_PERMISSIONS, permissions);

const REQUIRES_PLATFORM_ROLE = 'nf:requiresPlatformRole';

/** The route needs any platform role (what it returns depends on the permissions held). */
export const RequirePlatformRole = (): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRES_PLATFORM_ROLE, true);

const REQUIRES_SUPER_ADMIN = 'nf:requiresSuperAdmin';

/** The route is for Super Admins only, whatever permissions other roles hold. */
export const RequireSuperAdmin = (): MethodDecorator & ClassDecorator =>
  SetMetadata(REQUIRES_SUPER_ADMIN, true);

export type AccessRequest = AuthedRequest & { platformAccess?: PlatformAccess };

/**
 * Global guard that runs after the AuthGuard. Checks platform permissions
 * on the server for every annotated route, and requires a session that
 * passed two-factor sign-in for any platform permission.
 */
@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: AccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<PlatformPermission[] | undefined>(
      REQUIRED_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );
    const anyRole = this.reflector.getAllAndOverride<boolean | undefined>(REQUIRES_PLATFORM_ROLE, [
      context.getHandler(),
      context.getClass(),
    ]);
    const superOnly = this.reflector.getAllAndOverride<boolean | undefined>(REQUIRES_SUPER_ADMIN, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (!required?.length && !anyRole && !superOnly) return true;

    const req = context.switchToHttp().getRequest<AccessRequest>();
    const auth = req.auth;
    if (!auth) {
      throw new ProblemException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHENTICATED,
        'Please log in.',
      );
    }

    const access = await this.access.platformAccess(auth.user.id);
    req.platformAccess = access;
    const allowed =
      (!superOnly || access.roles.includes(PLATFORM_ROLES.SUPER_ADMIN)) &&
      (required?.length
        ? required.every((p) => access.permissions.has(p))
        : access.roles.length > 0);
    if (!allowed) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'You do not have permission to do this.',
      );
    }
    if (!auth.mfaEnabled) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.MFA_SETUP_REQUIRED,
        'Platform roles need two-factor sign-in. Turn it on in Account security.',
      );
    }
    if (!auth.mfaVerified) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.MFA_REQUIRED,
        'Log in again with your authenticator code to use admin tools.',
      );
    }
    return true;
  }
}
