import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { AUDIT_ACTIONS, ERROR_CODES, MFA_RECOVERY_CODE_COUNT } from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { randomInt } from 'node:crypto';
import { decrypt, encrypt, sha256Hex } from '../common/crypto';
import { ProblemException } from '../common/problem-details';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { AuditService } from '../audit/audit.service';
import { PRISMA } from '../infrastructure/database.module';
import type { AuthUser } from './auth.types';
import { generateTotpSecret, otpauthUri, verifyTotp } from './totp';

const RECOVERY_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';

function recoveryCode(): string {
  const chars = Array.from(
    { length: 10 },
    () => RECOVERY_ALPHABET[randomInt(RECOVERY_ALPHABET.length)],
  ).join('');
  return `${chars.slice(0, 5)}-${chars.slice(5)}`;
}

export function invalidMfaCode(): ProblemException {
  return new ProblemException(
    HttpStatus.BAD_REQUEST,
    ERROR_CODES.INVALID_CODE,
    'That code did not work. Check your authenticator app and try again.',
  );
}

/** TOTP two-factor sign-in with single-use recovery codes. */
@Injectable()
export class MfaService {
  private readonly key: Buffer;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) config: ApiEnv,
    private readonly audit: AuditService,
  ) {
    this.key = Buffer.from(config.MFA_ENCRYPTION_KEY, 'base64');
  }

  async status(userId: string): Promise<{ enabled: boolean; recoveryCodesLeft: number }> {
    const [factor, left] = await Promise.all([
      this.prisma.mfaFactor.findFirst({ where: { userId, confirmedAt: { not: null } } }),
      this.prisma.mfaRecoveryCode.count({ where: { userId, usedAt: null } }),
    ]);
    return { enabled: factor !== null, recoveryCodesLeft: factor ? left : 0 };
  }

  /** Starts setup: a fresh secret shown once as a QR code and text. */
  async startEnrollment(user: AuthUser): Promise<{ secret: string; otpauthUri: string }> {
    const confirmed = await this.prisma.mfaFactor.count({
      where: { userId: user.id, confirmedAt: { not: null } },
    });
    if (confirmed > 0) {
      throw new ProblemException(
        HttpStatus.CONFLICT,
        ERROR_CODES.CONFLICT,
        'Two-factor sign-in is already on. Turn it off first to set up a new app.',
      );
    }
    const secret = generateTotpSecret();
    await this.prisma.$transaction([
      this.prisma.mfaFactor.deleteMany({ where: { userId: user.id, confirmedAt: null } }),
      this.prisma.mfaFactor.create({
        data: { userId: user.id, secretEncrypted: encrypt(secret, this.key) },
      }),
    ]);
    return { secret, otpauthUri: otpauthUri(secret, user.email ?? user.phone ?? user.id) };
  }

  /** Confirms setup with a first code and returns recovery codes (shown once). */
  async confirmEnrollment(
    userId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<{ recoveryCodes: string[] }> {
    const factor = await this.prisma.mfaFactor.findFirst({
      where: { userId, confirmedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (!factor) {
      throw new ProblemException(
        HttpStatus.BAD_REQUEST,
        ERROR_CODES.BAD_REQUEST,
        'Start two-factor setup first.',
      );
    }
    const step = verifyTotp(decrypt(factor.secretEncrypted, this.key), code);
    if (step === null) throw invalidMfaCode();

    const codes = Array.from({ length: MFA_RECOVERY_CODE_COUNT }, recoveryCode);
    await this.prisma.$transaction(async (tx) => {
      await tx.mfaFactor.update({
        where: { id: factor.id },
        data: { confirmedAt: new Date(), lastUsedStep: step },
      });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.createMany({
        data: codes.map((c) => ({ userId, codeHash: sha256Hex(c) })),
      });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_MFA_ENABLED,
          actorUserId: userId,
          targetType: 'user',
          targetId: userId,
        },
        meta,
        tx,
      );
    });
    return { recoveryCodes: codes };
  }

  /** Checks a TOTP code, or burns a recovery code. */
  async verify(
    userId: string,
    code: string,
    meta: RequestMeta,
  ): Promise<'totp' | 'recovery' | null> {
    const factor = await this.prisma.mfaFactor.findFirst({
      where: { userId, confirmedAt: { not: null } },
    });
    if (!factor) return null;

    if (/^\d+$/.test(code)) {
      const step = verifyTotp(decrypt(factor.secretEncrypted, this.key), code, {
        lastUsedStep: factor.lastUsedStep,
      });
      if (step === null) return null;
      // Conditional write refuses a concurrent replay of the same code.
      const updated = await this.prisma.mfaFactor.updateMany({
        where: {
          id: factor.id,
          OR: [{ lastUsedStep: null }, { lastUsedStep: { lt: step } }],
        },
        data: { lastUsedStep: step },
      });
      return updated.count === 1 ? 'totp' : null;
    }

    const used = await this.prisma.mfaRecoveryCode.updateMany({
      where: { userId, codeHash: sha256Hex(code), usedAt: null },
      data: { usedAt: new Date() },
    });
    if (used.count !== 1) return null;
    this.audit.recordQuietly(
      {
        action: AUDIT_ACTIONS.USER_MFA_RECOVERY_CODE_USED,
        actorUserId: userId,
        targetType: 'user',
        targetId: userId,
      },
      meta,
    );
    return 'recovery';
  }

  async disable(userId: string, meta: RequestMeta): Promise<void> {
    await this.prisma.$transaction(async (tx) => {
      await tx.mfaFactor.deleteMany({ where: { userId } });
      await tx.mfaRecoveryCode.deleteMany({ where: { userId } });
      await this.audit.record(
        {
          action: AUDIT_ACTIONS.USER_MFA_DISABLED,
          actorUserId: userId,
          targetType: 'user',
          targetId: userId,
        },
        meta,
        tx,
      );
    });
  }
}
