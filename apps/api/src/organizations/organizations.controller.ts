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
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import {
  branchSchema,
  createOrganizationSchema,
  updateBranchSchema,
  updateOrganizationSchema,
  verificationRequestSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext } from '../identity/auth.types';
import { Auth, Public } from '../identity/decorators';
import { type OrgRequest, RequireOrgPermissions } from './org-permissions.guard';
import { OrganizationsService } from './organizations.service';
import { VerificationService } from './verification.service';

const uuid = new ParseUUIDPipe();

@ApiTags('Organizations')
@Controller()
export class OrganizationsController {
  constructor(
    private readonly orgs: OrganizationsService,
    private readonly verification: VerificationService,
  ) {}

  /** Creates an organization; the creator becomes its owner. */
  @Post('orgs')
  @HttpCode(HttpStatus.CREATED)
  async create(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(createOrganizationSchema)) body: z.output<typeof createOrganizationSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.orgs.create(auth.user.id, body, requestMeta(req)) };
  }

  /** Organizations I belong to. */
  @Get('me/organizations')
  async mine(@Auth() auth: AuthContext) {
    return { data: await this.orgs.listMine(auth.user.id) };
  }

  /** Public company page. */
  @Public()
  @Get('organizations/:slug')
  async publicProfile(@Param('slug') slug: string) {
    return { data: await this.orgs.getPublic(slug.toLowerCase()) };
  }

  @Get('orgs/:orgId')
  @RequireOrgPermissions()
  async get(@Param('orgId') orgId: string, @Req() req: OrgRequest) {
    const access = req.orgAccess!;
    return {
      data: {
        ...(await this.orgs.get(orgId)),
        me: {
          memberId: access.memberId,
          roles: access.roles,
          permissions: [...access.permissions].sort(),
          isOwner: access.isOwner,
        },
      },
    };
  }

  @Patch('orgs/:orgId')
  @RequireOrgPermissions(O.PROFILE_MANAGE)
  async update(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(updateOrganizationSchema)) body: z.output<typeof updateOrganizationSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.orgs.update(orgId, auth.user.id, body, requestMeta(req)) };
  }

  @Get('orgs/:orgId/branches')
  @RequireOrgPermissions(O.BRANCHES_READ)
  async branches(@Param('orgId') orgId: string) {
    return { data: await this.orgs.listBranches(orgId) };
  }

  @Post('orgs/:orgId/branches')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.BRANCHES_MANAGE)
  async createBranch(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(branchSchema)) body: z.output<typeof branchSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.orgs.createBranch(orgId, auth.user.id, body, requestMeta(req)) };
  }

  @Patch('orgs/:orgId/branches/:branchId')
  @RequireOrgPermissions(O.BRANCHES_MANAGE)
  async updateBranch(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('branchId', uuid) branchId: string,
    @Body(new ZodPipe(updateBranchSchema)) body: z.output<typeof updateBranchSchema>,
    @Req() req: OrgRequest,
  ) {
    return {
      data: await this.orgs.updateBranch(orgId, branchId, auth.user.id, body, requestMeta(req)),
    };
  }

  @Delete('orgs/:orgId/branches/:branchId')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrgPermissions(O.BRANCHES_MANAGE)
  async deleteBranch(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Param('branchId', uuid) branchId: string,
    @Req() req: OrgRequest,
  ): Promise<void> {
    await this.orgs.deleteBranch(orgId, branchId, auth.user.id, requestMeta(req));
  }

  @Get('orgs/:orgId/verification-requests')
  @RequireOrgPermissions(O.PROFILE_MANAGE)
  async verificationRequests(@Param('orgId') orgId: string) {
    return { data: await this.verification.listForOrganization(orgId) };
  }

  @Post('orgs/:orgId/verification-requests')
  @HttpCode(HttpStatus.CREATED)
  @RequireOrgPermissions(O.PROFILE_MANAGE)
  async requestVerification(
    @Auth() auth: AuthContext,
    @Param('orgId') orgId: string,
    @Body(new ZodPipe(verificationRequestSchema)) body: z.output<typeof verificationRequestSchema>,
    @Req() req: OrgRequest,
  ) {
    return { data: await this.verification.submit(orgId, auth.user.id, body, requestMeta(req)) };
  }
}
