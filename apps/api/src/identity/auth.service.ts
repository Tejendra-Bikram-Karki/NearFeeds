import { HttpStatus, Inject, Injectable, Logger } from '@nestjs/common';
import { AUDIT_ACTIONS, ERROR_CODES, RATE_LIMITS } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import type { Identifier } from '@nearfeeds/validation';
import { sha256Hex } from '../common/crypto';
import { ProblemException } from '../common/problem-details';
import { RateLimitService } from '../common/rate-limit.service';
import type { RequestMeta } from '../common/request-context';
import { AuditService } from '../audit/audit.service';
import { PRISMA } from '../infrastructure/database.module';
import { SmsService } from '../infrastructure/messaging/sms.service';
import type { AuthContext, AuthUser } from './auth.types';
import { invalidMfaCode, MfaService } from './mfa.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { VerificationService } from './verification.service';

type LoginOutcome =
  | 'success'
  | 'invalid_credentials'
  | 'not_verified'
  | 'disabled'
  | 'rate_limited'
  | 'mfa_required'
  | 'mfa_failed';

export type LoginResult =
  | { status: 'authenticated'; user: AuthUser; token: string; expiresAt: Date }
  | { status: 'mfa_required'; token: string; expiresAt: Date };

const USER_SELECT = {
  id: true,
  email: true,
  phone: true,
  fullName: true,
  status: true,
  emailVerifiedAt: true,
  phoneVerifiedAt: true,
  credential: { select: { passwordHash: true } },
} as const;

/** Hashes an identifier for rate-limit keys so Redis holds no contact details. */
function idKey(identifier: Identifier): string {
  return sha256Hex(`${identifier.kind}:${identifier.value}`).slice(0, 32);
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly passwords: PasswordService,
    private readonly sessions: SessionService,
    private readonly verifications: VerificationService,
    private readonly mfa: MfaService,
    private readonly rateLimits: RateLimitService,
    private readonly audit: AuditService,
    private readonly sms: SmsService,
  ) {}

  private findByIdentifier(identifier: Identifier) {
    return this.prisma.user.findUnique({
      where:
        identifier.kind === 'email' ? { email: identifier.value } : { phone: identifier.value },
      select: USER_SELECT,
    });
  }

  private static isVerified(
    user: { emailVerifiedAt: Date | null; phoneVerifiedAt: Date | null },
    identifier: Identifier,
  ): boolean {
    return identifier.kind === 'email'
      ? user.emailVerifiedAt !== null
      : user.phoneVerifiedAt !== null;
  }

  async register(
    input: {
      fullName: string;
      email?: string | undefined;
      phone?: string | undefined;
      password: string;
      timeZone?: string | undefined;
    },
    meta: RequestMeta,
  ): Promise<{ channels: ('email' | 'sms')[] }> {
    await this.rateLimits.consume('register:ip', meta.ip ?? 'unknown', RATE_LIMITS.REGISTER_PER_IP);
    if (input.phone && !input.email) this.sms.assertAvailable();

    const existing = await this.prisma.user.findFirst({
      where: {
        OR: [
          ...(input.email ? [{ email: input.email }] : []),
          ...(input.phone ? [{ phone: input.phone }] : []),
        ],
      },
      select: { id: true },
    });
    if (existing) {
      throw new ProblemException(
        HttpStatus.CONFLICT,
        ERROR_CODES.ALREADY_REGISTERED,
        'An account already uses this email or phone number. Log in or reset your password.',
      );
    }

    const passwordHash = await this.passwords.hash(input.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.user.create({
        data: {
          fullName: input.fullName,
          email: input.email ?? null,
          phone: input.phone ?? null,
          ...(input.timeZone ? { timezone: input.timeZone } : {}),
          credential: { create: { passwordHash } },
        },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_REGISTERED,
          actorUserId: created.id,
          targetType: 'user',
          targetId: created.id,
          metadata: { email: Boolean(input.email), phone: Boolean(input.phone) },
        },
        meta,
        tx,
      );
      return created;
    });

    const channels: ('email' | 'sms')[] = [];
    if (input.email) {
      try {
        await this.verifications.issue({
          userId: user.id,
          purpose: 'email_verification',
          channel: 'email',
          target: input.email,
        });
      } catch (error) {
        // The account exists now. Failing here would leave the person with an
        // error and, on retry, "already registered"; they can ask for a new
        // code from the verify screen once email is working.
        this.logger.warn({ err: error, userId: user.id }, 'Verification email not sent at sign-up');
      }
      channels.push('email');
    }
    if (input.phone && this.sms.available) {
      await this.verifications.issue({
        userId: user.id,
        purpose: 'phone_verification',
        channel: 'sms',
        target: input.phone,
      });
      channels.push('sms');
    }
    return { channels };
  }

  /** Sends a verification code. Silent for unknown or already verified contacts. */
  async sendVerificationCode(identifier: Identifier, meta: RequestMeta): Promise<void> {
    await this.rateLimits.consume('otp:ip', meta.ip ?? 'unknown', RATE_LIMITS.OTP_SEND_PER_IP);
    await this.rateLimits.consume('otp:target', idKey(identifier), RATE_LIMITS.OTP_SEND_PER_TARGET);
    const user = await this.findByIdentifier(identifier);
    if (!user || user.status === 'disabled' || AuthService.isVerified(user, identifier)) return;
    await this.verifications.issue({
      userId: user.id,
      purpose: identifier.kind === 'email' ? 'email_verification' : 'phone_verification',
      channel: identifier.kind === 'email' ? 'email' : 'sms',
      target: identifier.value,
    });
  }

  async verifyContact(identifier: Identifier, code: string, meta: RequestMeta): Promise<void> {
    await this.rateLimits.consume(
      'otp-verify:ip',
      meta.ip ?? 'unknown',
      RATE_LIMITS.OTP_VERIFY_PER_IP,
    );
    const user = await this.findByIdentifier(identifier);
    if (!user || user.status === 'disabled') {
      throw new ProblemException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_CODE,
        'That code is wrong or has expired. Request a new one.',
      );
    }
    if (AuthService.isVerified(user, identifier)) return;

    const isEmail = identifier.kind === 'email';
    await this.verifications.consume({
      userId: user.id,
      purpose: isEmail ? 'email_verification' : 'phone_verification',
      target: identifier.value,
      code,
    });
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: user.id },
        data: {
          ...(isEmail ? { emailVerifiedAt: new Date() } : { phoneVerifiedAt: new Date() }),
          ...(user.status === 'pending_verification' ? { status: 'active' } : {}),
        },
      });
      await this.audit.record(
        {
          action: isEmail ? AUDIT_ACTIONS.USER_EMAIL_VERIFIED : AUDIT_ACTIONS.USER_PHONE_VERIFIED,
          actorUserId: user.id,
          targetType: 'user',
          targetId: user.id,
        },
        meta,
        tx,
      );
    });
  }

  private async recordLogin(userId: string | null, outcome: LoginOutcome, meta: RequestMeta) {
    await this.prisma.loginEvent.create({
      data: { userId, outcome, ip: meta.ip, userAgent: meta.userAgent },
    });
  }

  async login(identifier: Identifier, password: string, meta: RequestMeta): Promise<LoginResult> {
    const key = idKey(identifier);
    try {
      await this.rateLimits.consume('login:ip', meta.ip ?? 'unknown', RATE_LIMITS.LOGIN_PER_IP);
      await this.rateLimits.consume('login:id', key, RATE_LIMITS.LOGIN_PER_IDENTIFIER);
    } catch (error) {
      const user = await this.findByIdentifier(identifier);
      await this.recordLogin(user?.id ?? null, 'rate_limited', meta);
      throw error;
    }

    const user = await this.findByIdentifier(identifier);
    const ok = await this.passwords.verify(user?.credential?.passwordHash, password);
    if (!user || !ok) {
      await this.recordLogin(user?.id ?? null, 'invalid_credentials', meta);
      if (user) {
        this.audit.recordQuietly(
          { action: AUDIT_ACTIONS.USER_LOGIN_FAILED, targetType: 'user', targetId: user.id },
          meta,
        );
      }
      throw new ProblemException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.INVALID_CREDENTIALS,
        'The email, phone number or password is incorrect.',
      );
    }

    if (user.status === 'disabled') {
      await this.recordLogin(user.id, 'disabled', meta);
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.ACCOUNT_DISABLED,
        'This account has been disabled. Contact support if you think this is a mistake.',
      );
    }
    if (!AuthService.isVerified(user, identifier)) {
      await this.recordLogin(user.id, 'not_verified', meta);
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.ACCOUNT_NOT_VERIFIED,
        identifier.kind === 'email'
          ? 'Verify your email address first. We can send you a new code.'
          : 'Verify your phone number first. We can send you a new code.',
      );
    }

    await this.rateLimits.reset('login:id', key);
    const { enabled: mfaEnabled } = await this.mfa.status(user.id);
    if (mfaEnabled) {
      const session = await this.sessions.create(user.id, meta, { mfaPending: true });
      await this.recordLogin(user.id, 'mfa_required', meta);
      return { status: 'mfa_required', token: session.token, expiresAt: session.expiresAt };
    }

    const session = await this.sessions.create(user.id, meta, { mfaPending: false });
    await this.completeLogin(user.id, session.sessionId, meta, false);
    const { credential: _c, emailVerifiedAt: _e, phoneVerifiedAt: _p, ...authUser } = user;
    return {
      status: 'authenticated',
      user: authUser,
      token: session.token,
      expiresAt: session.expiresAt,
    };
  }

  private async completeLogin(userId: string, sessionId: string, meta: RequestMeta, mfa: boolean) {
    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: userId }, data: { lastLoginAt: new Date() } });
      await tx.loginEvent.create({
        data: { userId, outcome: 'success', ip: meta.ip, userAgent: meta.userAgent },
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_LOGIN,
          actorUserId: userId,
          targetType: 'session',
          targetId: sessionId,
          metadata: { mfa },
        },
        meta,
        tx,
      );
    });
  }

  /**
   * Second step of login. The pending session is replaced by a new one, so
   * the token that only proved the password never becomes a full session.
   */
  async completeMfa(
    auth: AuthContext,
    code: string,
    meta: RequestMeta,
  ): Promise<{ user: AuthUser; token: string; expiresAt: Date }> {
    await this.rateLimits.consume(
      'mfa:session',
      auth.sessionId,
      RATE_LIMITS.MFA_VERIFY_PER_SESSION,
    );
    const method = await this.mfa.verify(auth.user.id, code, meta);
    if (!method) {
      await this.recordLogin(auth.user.id, 'mfa_failed', meta);
      throw invalidMfaCode();
    }
    await this.sessions.revoke(auth.sessionId, 'mfa_upgraded');
    const session = await this.sessions.create(auth.user.id, meta, {
      mfaPending: false,
      mfaVerified: true,
    });
    await this.completeLogin(auth.user.id, session.sessionId, meta, true);
    return { user: auth.user, token: session.token, expiresAt: session.expiresAt };
  }

  async logout(auth: AuthContext, meta: RequestMeta): Promise<void> {
    await this.sessions.revoke(auth.sessionId, 'logout');
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.USER_LOGOUT,
        actorUserId: auth.user.id,
        targetType: 'session',
        targetId: auth.sessionId,
      },
      meta,
    );
  }

  /** Always succeeds from the caller's view, so it does not reveal accounts. */
  async requestPasswordReset(identifier: Identifier, meta: RequestMeta): Promise<void> {
    await this.rateLimits.consume('otp:ip', meta.ip ?? 'unknown', RATE_LIMITS.OTP_SEND_PER_IP);
    await this.rateLimits.consume(
      'reset:target',
      idKey(identifier),
      RATE_LIMITS.PASSWORD_RESET_PER_TARGET,
    );
    const user = await this.findByIdentifier(identifier);
    // An unconfirmed contact gets a code too: someone who signed up while email
    // was down must still be able to get in. Using the code confirms the
    // contact, since it proves the person receives messages there.
    if (!user || user.status === 'disabled') return;
    if (identifier.kind === 'phone' && !this.sms.available) return;
    try {
      await this.verifications.issue({
        userId: user.id,
        purpose: 'password_reset',
        channel: identifier.kind === 'email' ? 'email' : 'sms',
        target: identifier.value,
      });
    } catch (error) {
      // A resend cooldown or an email outage must look like success too, or
      // the answer would reveal that the account exists.
      const code = (error as { code?: string }).code;
      if (code === ERROR_CODES.RATE_LIMITED) return;
      if (code === ERROR_CODES.SERVICE_UNAVAILABLE) {
        this.logger.warn({ err: error, userId: user.id }, 'Password reset code not sent');
        return;
      }
      throw error;
    }
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.USER_PASSWORD_RESET_REQUESTED,
        targetType: 'user',
        targetId: user.id,
      },
      meta,
    );
  }

  async resetPassword(
    identifier: Identifier,
    code: string,
    password: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.rateLimits.consume(
      'otp-verify:ip',
      meta.ip ?? 'unknown',
      RATE_LIMITS.OTP_VERIFY_PER_IP,
    );
    const user = await this.findByIdentifier(identifier);
    if (!user || user.status === 'disabled') {
      throw new ProblemException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.INVALID_CODE,
        'That code is wrong or has expired. Request a new one.',
      );
    }
    await this.verifications.consume({
      userId: user.id,
      purpose: 'password_reset',
      target: identifier.value,
      code,
    });
    const passwordHash = await this.passwords.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await tx.userCredential.upsert({
        where: { userId: user.id },
        create: { userId: user.id, passwordHash },
        update: { passwordHash, passwordUpdatedAt: new Date() },
      });
      if (!AuthService.isVerified(user, identifier)) {
        await tx.user.update({
          where: { id: user.id },
          data: {
            ...(identifier.kind === 'email'
              ? { emailVerifiedAt: new Date() }
              : { phoneVerifiedAt: new Date() }),
            ...(user.status === 'pending_verification' ? { status: 'active' } : {}),
          },
        });
      }
      await this.sessions.revokeAll(user.id, 'password_reset', { db: tx });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_PASSWORD_RESET,
          actorUserId: user.id,
          targetType: 'user',
          targetId: user.id,
        },
        meta,
        tx,
      );
    });
    await this.rateLimits.reset('login:id', idKey(identifier));
  }

  async changePassword(
    auth: AuthContext,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<void> {
    await this.assertPassword(auth.user.id, currentPassword);
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.$transaction(async (tx) => {
      await tx.userCredential.update({
        where: { userId: auth.user.id },
        data: { passwordHash, passwordUpdatedAt: new Date() },
      });
      await this.sessions.revokeAll(auth.user.id, 'password_changed', {
        exceptSessionId: auth.sessionId,
        db: tx,
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_PASSWORD_CHANGED,
          actorUserId: auth.user.id,
          targetType: 'user',
          targetId: auth.user.id,
        },
        meta,
        tx,
      );
    });
  }

  /** Re-checks the password for sensitive actions (step-up). */
  async assertPassword(userId: string, password: string): Promise<void> {
    const credential = await this.prisma.userCredential.findUnique({ where: { userId } });
    if (!(await this.passwords.verify(credential?.passwordHash, password))) {
      throw new ProblemException(
        HttpStatus.FORBIDDEN,
        ERROR_CODES.INVALID_CREDENTIALS,
        'Your password is incorrect.',
      );
    }
  }
}
