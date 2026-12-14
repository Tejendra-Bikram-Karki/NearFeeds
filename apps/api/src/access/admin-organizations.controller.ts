import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AUDIT_ACTIONS, PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import type { Prisma, PrismaClient } from '@nearfeeds/database';
import {
  organizationStatusSchema,
  paginationQuerySchema,
  verificationDecisionSchema,
} from '@nearfeeds/validation';
import { z } from 'zod';
import { AuditService } from '../audit/audit.service';
import { notFound } from '../common/errors';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import type { AuthContext, AuthedRequest } from '../identity/auth.types';
import { Auth } from '../identity/decorators';
import { PRISMA } from '../infrastructure/database.module';
import { VerificationService } from '../organizations/verification.service';
import { RequirePermissions } from './permissions.guard';

const uuid = new ParseUUIDPipe();

const orgListQuery = paginationQuerySchema.extend({
  q: z.string().trim().max(150).optional(),
  status: z.enum(['active', 'suspended', 'closed']).optional(),
  verification: z.enum(['unverified', 'pending', 'verified', 'rejected']).optional(),
});
const queueQuery = paginationQuerySchema.extend({
  status: z.enum(['pending', 'approved', 'rejected']).optional(),
});

/** Platform administration of organizations and employer verification. */
@ApiTags('Admin')
@Controller('admin')
export class AdminOrganizationsController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly verification: VerificationService,
    private readonly audit: AuditService,
  ) {}

  @Get('organizations')
  @RequirePermissions(P.ORGANIZATIONS_READ)
  async list(@Query(new ZodPipe(orgListQuery)) query: z.output<typeof orgListQuery>) {
    const where: Prisma.OrganizationWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.verification ? { verification: query.verification } : {}),
      ...(query.q
        ? {
            OR: [
              { name: { contains: query.q, mode: 'insensitive' } },
              { slug: { contains: query.q.toLowerCase() } },
              { panNumber: query.q },
            ],
          }
        : {}),
      ...(query.cursor ? { id: { lt: query.cursor } } : {}),
    };
    const rows = await this.prisma.organization.findMany({
      where,
      select: {
        id: true,
        slug: true,
        name: true,
        status: true,
        verification: true,
        createdAt: true,
        _count: { select: { members: { where: { status: 'active' } }, branches: true } },
      },
      orderBy: { id: 'desc' },
      take: query.limit + 1,
    });
    const page = rows.slice(0, query.limit);
    return {
      data: page,
      meta: { nextCursor: rows.length > query.limit ? (page.at(-1)?.id ?? null) : null },
    };
  }

  /** Suspend (read-only for its members) or reactivate an organization. */
  @Post('organizations/:id/status')
  @HttpCode(HttpStatus.OK)
  @RequirePermissions(P.ORGANIZATIONS_MANAGE)
  async setStatus(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(organizationStatusSchema)) body: z.output<typeof organizationStatusSchema>,
    @Req() req: AuthedRequest,
  ) {
    const org = await this.prisma.organization.findUnique({ where: { id } });
    if (!org || org.status === 'closed') throw notFound('Organization not found.');
    await this.prisma.$transaction(async (tx) => {
      await tx.organization.update({
        where: { id },
        data: { status: body.status, statusReason: body.status === 'active' ? null : body.reason },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.ADMIN_ORG_STATUS_CHANGED,
          actorUserId: auth.user.id,
          organizationId: id,
          targetType: 'organization',
          targetId: id,
          metadata: { from: org.status, to: body.status, reason: body.reason },
        },
        requestMeta(req),
        tx,
      );
    });
    return { data: { id, status: body.status } };
  }

  @Get('verification-requests')
  @RequirePermissions(P.VERIFICATION_READ)
  queue(@Query(new ZodPipe(queueQuery)) query: z.output<typeof queueQuery>) {
    return this.verification.queue(query);
  }

  @Post('verification-requests/:id/decision')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermissions(P.VERIFICATION_DECIDE)
  async decide(
    @Auth() auth: AuthContext,
    @Param('id', uuid) id: string,
    @Body(new ZodPipe(verificationDecisionSchema))
    body: z.output<typeof verificationDecisionSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.verification.decide(id, auth.user.id, body, requestMeta(req));
  }
}
