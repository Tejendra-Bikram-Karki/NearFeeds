import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Inject,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { AUDIT_ACTIONS, ERROR_CODES } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import {
  changePasswordSchema,
  mfaConfirmSchema,
  mfaDisableSchema,
  preferencesSchema,
} from '@nearfeeds/validation';
import type { z } from 'zod';
import { AccessService } from '../access/access.service';
import { AuditService } from '../audit/audit.service';
import { ProblemException } from '../common/problem-details';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import { PRISMA } from '../infrastructure/database.module';
import { AuthService } from './auth.service';
import type { AuthContext, AuthedRequest } from './auth.types';
import { Auth } from './decorators';
import { invalidMfaCode, MfaService } from './mfa.service';
import { SessionService } from './session.service';

/** The signed-in user's own account: profile, sessions, history and security. */
@ApiTags('Account')
@Controller('me')
export class AccountController {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
    private readonly mfa: MfaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async me(@Auth() auth: AuthContext) {
    const [user, platform, mfa] = await Promise.all([
      this.prisma.user.findUniqueOrThrow({
        where: { id: auth.user.id },
        select: {
          id: true,
          fullName: true,
          email: true,
          emailVerifiedAt: true,
          phone: true,
          phoneVerifiedAt: true,
          status: true,
          locale: true,
          timezone: true,
          lastLoginAt: true,
          createdAt: true,
          employerMode: true,
          avatarDocumentId: true,
          _count: { select: { memberships: { where: { status: 'active' } } } },
        },
      }),
      this.access.platformAccess(auth.user.id),
      this.mfa.status(auth.user.id),
    ]);
    const { _count, avatarDocumentId, ...rest } = user;
    return {
      data: {
        ...rest,
        avatarId: avatarDocumentId,
        organizationCount: _count.memberships,
        /** Show the Employer area: turned on, or already part of a team. */
        isEmployer: rest.employerMode || _count.memberships > 0,
        mfa,
        platformRoles: platform.roles,
        platformPermissions: [...platform.permissions].sort(),
      },
    };
  }

  @Patch('preferences')
  async preferences(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(preferencesSchema)) body: z.output<typeof preferencesSchema>,
  ) {
    const user = await this.prisma.user.update({
      where: { id: auth.user.id },
      data: {
        ...(body.employerMode !== undefined ? { employerMode: body.employerMode } : {}),
        ...(body.timeZone ? { timezone: body.timeZone } : {}),
      },
      select: { employerMode: true, timezone: true },
    });
    return { data: user };
  }

  @Get('sessions')
  async listSessions(@Auth() auth: AuthContext) {
    const sessions = await this.sessions.listActive(auth.user.id);
    return {
      data: sessions.map((s) => ({ ...s, current: s.id === auth.sessionId })),
    };
  }

  @Delete('sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async revokeSession(
    @Auth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe({ version: '7' })) id: string,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    const session = await this.prisma.userSession.findFirst({
      where: { id, userId: auth.user.id, revokedAt: null },
      select: { id: true },
    });
    if (!session) {
      throw new ProblemException(HttpStatus.NOT_FOUND, ERROR_CODES.NOT_FOUND, 'Session not found.');
    }
    await this.sessions.revoke(id, 'user_revoked');
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.USER_SESSION_REVOKED,
        actorUserId: auth.user.id,
        targetType: 'session',
        targetId: id,
      },
      requestMeta(req),
    );
  }

  /** Signs out every other device. */
  @Post('sessions/revoke-others')
  @HttpCode(HttpStatus.OK)
  async revokeOthers(@Auth() auth: AuthContext, @Req() req: AuthedRequest) {
    const count = await this.sessions.revokeAll(auth.user.id, 'user_revoked_others', {
      exceptSessionId: auth.sessionId,
    });
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.USER_SESSION_REVOKED,
        actorUserId: auth.user.id,
        targetType: 'user',
        targetId: auth.user.id,
        metadata: { others: count },
      },
      requestMeta(req),
    );
    return { data: { revoked: count } };
  }

  @Get('login-history')
  async loginHistory(@Auth() auth: AuthContext) {
    const events = await this.prisma.loginEvent.findMany({
      where: { userId: auth.user.id },
      select: { id: true, outcome: true, ip: true, userAgent: true, occurredAt: true },
      orderBy: { occurredAt: 'desc' },
      take: 50,
    });
    return { data: events };
  }

  @Post('password')
  @HttpCode(HttpStatus.NO_CONTENT)
  async changePassword(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(changePasswordSchema)) body: z.output<typeof changePasswordSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.auth.changePassword(auth, body.currentPassword, body.newPassword, requestMeta(req));
  }

  @Get('mfa')
  async mfaStatus(@Auth() auth: AuthContext) {
    return { data: await this.mfa.status(auth.user.id) };
  }

  /** Step 1 of setup: returns the secret and otpauth URI for the QR code. */
  @Post('mfa/totp')
  @HttpCode(HttpStatus.OK)
  async startTotp(@Auth() auth: AuthContext) {
    return { data: await this.mfa.startEnrollment(auth.user) };
  }

  /** Step 2 of setup: the first code turns it on and returns recovery codes once. */
  @Post('mfa/totp/confirm')
  @HttpCode(HttpStatus.OK)
  async confirmTotp(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(mfaConfirmSchema)) body: z.output<typeof mfaConfirmSchema>,
    @Req() req: AuthedRequest,
  ) {
    const result = await this.mfa.confirmEnrollment(auth.user.id, body.code, requestMeta(req));
    await this.sessions.markMfaVerified(auth.sessionId);
    return { data: result };
  }

  @Post('mfa/disable')
  @HttpCode(HttpStatus.NO_CONTENT)
  async disableMfa(
    @Auth() auth: AuthContext,
    @Body(new ZodPipe(mfaDisableSchema)) body: z.output<typeof mfaDisableSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    const meta = requestMeta(req);
    await this.auth.assertPassword(auth.user.id, body.password);
    if (!(await this.mfa.verify(auth.user.id, body.code, meta))) throw invalidMfaCode();
    const platform = await this.access.platformAccess(auth.user.id);
    if (platform.roles.length > 0) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.FORBIDDEN,
        'Platform roles need two-factor sign-in, so it cannot be turned off.',
      );
    }
    await this.mfa.disable(auth.user.id, meta);
  }
}
