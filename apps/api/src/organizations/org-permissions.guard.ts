import {
  type CanActivate,
  type ExecutionContext,
  HttpStatus,
  Injectable,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ERROR_CODES, type OrganizationPermission } from '@nearfeeds/constants';
import { notFound } from '../common/errors';
import { ProblemException } from '../common/problem-details';
import type { AuthedRequest } from '../identity/auth.types';
import { type OrgAccess, OrgAccessService } from './org-access.service';

const ORG_PERMISSIONS = 'nf:orgPermissions';
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * The route acts inside the organization named by its `:orgId` parameter.
 * With no permissions listed, any active member may call it.
 */
export const RequireOrgPermissions = (
  ...permissions: OrganizationPermission[]
): MethodDecorator & ClassDecorator => SetMetadata(ORG_PERMISSIONS, permissions);

export type OrgRequest = AuthedRequest & { orgAccess?: OrgAccess };

/**
 * Global tenant guard (after AuthGuard). Non-members get 404, so the API
 * never confirms that another organization exists. Suspended organizations
 * are read-only.
 */
@Injectable()
export class OrgPermissionsGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly access: OrgAccessService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const required = this.reflector.getAllAndOverride<OrganizationPermission[] | undefined>(
      ORG_PERMISSIONS,
      [context.getHandler(), context.getClass()],
    );
    if (!required) return true;

    const req = context.switchToHttp().getRequest<OrgRequest>();
    const orgId = req.params['orgId'];
    if (!req.auth || typeof orgId !== 'string') {
      throw new Error('RequireOrgPermissions needs an authenticated route with :orgId');
    }
    if (!/^[0-9a-f-]{36}$/i.test(orgId)) throw notFound('Organization not found.');

    const access = await this.access.resolve(req.auth.user.id, orgId);
    if (!access) throw notFound('Organization not found.');
    req.orgAccess = access;

    if (!required.every((p) => access.permissions.has(p))) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.TENANT_FORBIDDEN,
        'Your role in this organization does not allow this.',
      );
    }
    if (access.organizationStatus === 'suspended' && !SAFE_METHODS.has(req.method)) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'This organization is suspended. Contact NearFeeds support.',
      );
    }
    return true;
  }
}
