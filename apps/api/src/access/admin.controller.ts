import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import {
  adminRevokeSessionsSchema,
  adminUserListQuerySchema,
  auditLogQuerySchema,
  disableUserSchema,
  platformRoleSchema,
  platformRoleUpdateSchema,
  roleGrantSchema,
  staffInviteSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { AdminService } from './admin.service';
import { type AccessRequest, RequirePermissions, RequirePlatformRole } from './permissions.guard';

const uuid = new ParseUUIDPipe();

@ApiTags('Admin')
@Controller('admin')
export class AdminController {
  constructor(private readonly admin: AdminService) {}

  /** Counts for the admin home page, limited to what the caller may read. */
  @Get('overview')
  @RequirePlatformRole()
  async overview(@Req() req: AccessRequest) {
    const access = req.platformAccess ?? { roles: [], permissions: new Set<string>() };
    return { data: await this.admin.overview(access) };
  }

  @Get('users')
  @RequirePermissions(P.USERS_READ)
  listUsers(
    @Query(new ZodPipe(adminUserListQuerySchema)) query: z.output<typeof adminUserListQuerySchema>,
  ) {
    return this.admin.listUsers(query);
  }

  @Get('users/:id')
  @RequirePermissions(P.USERS_READ)
  async getUser(@Param('id', uuid) id: string) {
    return { data: await this.admin.getUser(id) };
  }

  @Post('users/:id/disable')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.USERS_MANAGE)
  async disableUser(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(disableUserSchema)) body: z.output<typeof disableUserSchema>,
    @Req() req: AccessRequest,
  ) {
    const access = req.platformAccess ?? { roles: [], permissions: new Set<string>() };
    return {
      data: await this.admin.disableUser(
        { id: auth.user.id, access },
        id,
        body.reason,
        requestMeta(req),
      ),
    };
  }

  @Post('users/:id/enable')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.USERS_MANAGE)
  async enableUser(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Req() req: AccessRequest,
  ) {
    return { data: await this.admin.enableUser(auth.user.id, id, requestMeta(req)) };
  }

  @Get('roles')
  @RequirePermissions(P.USERS_READ)
  async listRoles() {
    const roles = await this.admin.listPlatformRoles();
    return {
      data: roles.map((r) => ({ ...r, permissions: r.permissions.map((p) => p.permissionKey) })),
    };
  }

  @Post('users/:id/roles')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ROLES_ASSIGN)
  async grantRole(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(roleGrantSchema)) body: z.output<typeof roleGrantSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.admin.grantRole(this.actor(auth, req), id, body, requestMeta(req)),
    };
  }

  private actor(auth: AuthContext, req: AccessRequest) {
    return {
      id: auth.user.id,
      access: req.platformAccess ?? { roles: [], permissions: new Set<string>() },
    };
  }

  @Get('staff')
  @RequirePermissions(P.USERS_READ)
  async staff() {
    return { data: await this.admin.listStaff() };
  }

  @Post('staff')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ROLES_ASSIGN)
  async addStaff(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(staffInviteSchema)) body: z.output<typeof staffInviteSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.admin.grantRoleByEmail(this.actor(auth, req), body, requestMeta(req)),
    };
  }

  @Get('roles/detailed')
  @RequirePermissions(P.USERS_READ)
  async rolesDetailed() {
    return { data: await this.admin.listRolesDetailed() };
  }

  @Post('roles')
  @RequirePermissions(P.ROLES_MANAGE)
  async createRole(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(platformRoleSchema)) body: z.output<typeof platformRoleSchema>,
    @Req() req: AccessRequest,
  ) {
    return { data: await this.admin.createRole(this.actor(auth, req), body, requestMeta(req)) };
  }

  @Patch('roles/:key')
  @RequirePermissions(P.ROLES_MANAGE)
  async updateRole(
    @Auth() auth: AuthContext,
    @Param('key') key: string,
    @Body(new ZodPipe(platformRoleUpdateSchema)) body: z.output<typeof platformRoleUpdateSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.admin.updateRole(
        this.actor(auth, req),
        key.slice(0, 64),
        body,
        requestMeta(req),
      ),
    };
  }

  @Delete('roles/:key')
  @RequirePermissions(P.ROLES_MANAGE)
  async deleteRole(
    @Auth() auth: AuthContext,
    @Param('key') key: string,
    @Req() req: AccessRequest,
  ) {
    return { data: await this.admin.deleteRole(auth.user.id, key.slice(0, 64), requestMeta(req)) };
  }

  @Post('users/:id/sessions/revoke')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.USERS_MANAGE)
  async revokeSessions(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(adminRevokeSessionsSchema)) body: z.output<typeof adminRevokeSessionsSchema>,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.admin.revokeSessions(auth.user.id, id, body.reason, requestMeta(req)),
    };
  }

  @Delete('users/:id/roles/:roleKey')
  @RequirePermissions(P.ROLES_ASSIGN)
  async revokeRole(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Param('roleKey') roleKey: string,
    @Req() req: AccessRequest,
  ) {
    return {
      data: await this.admin.revokeRole(this.actor(auth, req), id, roleKey, requestMeta(req)),
    };
  }

  @Get('audit-logs')
  @RequirePermissions(P.AUDIT_READ)
  listAuditLogs(
    @Query(new ZodPipe(auditLogQuerySchema)) query: z.output<typeof auditLogQuerySchema>,
  ) {
    return this.admin.listAuditLogs(query);
  }
}
