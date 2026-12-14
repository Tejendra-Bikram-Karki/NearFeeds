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
  Put,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import {
  customRoleSchema,
  invitationSchema,
  memberRolesSchema,
  transferOwnershipSchema,
  updateCustomRoleSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { type OrgRequest, RequireOrgPermissions } from './org-permissions.guard';
import { TeamService } from './team.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Team')
@Controller()
export class TeamController {
  constructor(private readonly team: TeamService) {}

  @Get('orgs/:orgId/members')
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async members(@Param('orgId') orgId: string) {
    return { data: await this.team.listMembers(orgId) };
  }

  @Put('orgs/:orgId/members/:memberId/roles')
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async setRoles(
    @Auth() auth: AuthContext,
    @Param('memberId', uuid) memberId: string,
    @Body(new ZodPipe(memberRolesSchema)) body: z.output<typeof memberRolesSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.team.setMemberRoles(
        req.orgAccess!,
        auth.user.id,
        memberId,
        body.roleIds,
        requestMeta(req),
      ),
    };
  }

  /** Removes a member (team managers) or leaves (any member, for themselves). */
  @Delete('orgs/:orgId/members/:memberId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrgPermissions()
  async remove(
    @Auth() auth: AuthContext,
    @Param('memberId', uuid) memberId: string,
    @Req() req: OrgRequest,
  ): Promise<void> {
    await this.team.removeMember(req.orgAccess!, auth.user.id, memberId, requestMeta(req));
  }

  @Get('orgs/:orgId/invitations')
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async invitations(@Param('orgId') orgId: string) {
    return { data: await this.team.listInvitations(orgId) };
  }

  @Post('orgs/:orgId/invitations')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async invite(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(invitationSchema)) body: z.output<typeof invitationSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.team.invite(req.orgAccess!, auth.user.id, body, requestMeta(req)) };
  }

  @Delete('orgs/:orgId/invitations/:invitationId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async revoke(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('invitationId', uuid) invitationId: string,
    @Req() req: OrgRequest,
  ): Promise<void> {
    await this.team.revokeInvitation(orgId, invitationId, auth.user.id, requestMeta(req));
  }

  @Get('orgs/:orgId/roles')
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async roles(@Param('orgId') orgId: string) {
    return {
      data: await this.team.listRoles(orgId),
      meta: { assignablePermissions: this.team.permissionCatalogue() },
    };
  }

  @Post('orgs/:orgId/roles')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async createRole(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(customRoleSchema)) body: z.output<typeof customRoleSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.team.createRole(orgId, auth.user.id, body, requestMeta(req)) };
  }

  @Patch('orgs/:orgId/roles/:roleId')
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async updateRole(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('roleId', uuid) roleId: string,
    @Body(new ZodPipe(updateCustomRoleSchema)) body: z.output<typeof updateCustomRoleSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.team.updateRole(orgId, roleId, auth.user.id, body, requestMeta(req)),
    };
  }

  @Delete('orgs/:orgId/roles/:roleId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrgPermissions(O.MEMBERS_MANAGE)
  async deleteRole(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('roleId', uuid) roleId: string,
    @Req() req: OrgRequest,
  ): Promise<void> {
    await this.team.deleteRole(orgId, roleId, auth.user.id, requestMeta(req));
  }

  @Post('orgs/:orgId/ownership')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrgPermissions(O.OWNERSHIP_TRANSFER)
  async transfer(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(transferOwnershipSchema)) body: z.output<typeof transferOwnershipSchema>,
    @Req() req: OrgRequest,
  ): Promise<void> {
    await this.team.transferOwnership(req.orgAccess!, auth.user.id, body, requestMeta(req));
  }

  /** What an invitation link shows before signing in. The token is the secret. */
  @Public()
  @Get('invitations/:token')
  async preview(@Param('token') token: string) {
    return { data: await this.team.previewInvitation(token) };
  }

  @Post('invitations/:token/accept')
  @HttpCode(HttpStatus.OK)
  async accept(@Auth() auth: AuthContext, @Param('token') token: string, @Req() req: OrgRequest) {
    return { data: await this.team.acceptInvitation(token, auth.user.id, requestMeta(req)) };
  }
}
