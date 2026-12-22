import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import {
  ERROR_CODES,
  OTP_LENGTH,
  OTP_MAX_ATTEMPTS,
  OTP_RESEND_COOLDOWN_SECONDS,
  OTP_TTL_SECONDS,
  PASSWORD_RESET_TTL_SECONDS,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import { numericCode, safeEqual, sha256Hex } from '../common/crypto';
import { ProblemException } from '../common/problem-details';
import { RateLimitedException, waitText } from '../common/rate-limit.service';
import { PRISMA } from '../infrastructure/database.module';
import { MailService } from '../infrastructure/messaging/mail.service';
import { SmsService } from '../infrastructure/messaging/sms.service';

export type VerificationPurpose = 'email_verification' | 'phone_verification' | 'password_reset';
export type VerificationChannel = 'email' | 'sms';

function hashCode(userId: string, purpose: VerificationPurpose, code: string): string {
  return sha256Hex(`${userId}:${purpose}:${code}`);
}

const SUBJECTS: Record<VerificationPurpose, string> = {
  email_verification: 'Your NearFeeds verification code',
  phone_verification: 'Your NearFeeds verification code',
  password_reset: 'Reset your NearFeeds password',
};

/**
 * Six-digit one-time codes for contact verification and password reset.
 * Only a hash is stored; a new code replaces the previous one; each code
 * allows five guesses and expires.
 */
@Injectable()
export class VerificationService {
  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    private readonly mail: MailService,
    private readonly sms: SmsService,
  ) {}

  async issue(input: {
    userId: string;
    purpose: VerificationPurpose;
    channel: VerificationChannel;
    target: string;
  }): Promise<void> {
    if (input.channel === 'sms') this.sms.assertAvailable();

    const latest = await this.prisma.userVerification.findFirst({
      where: { userId: input.userId, purpose: input.purpose },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true },
    });
    const sinceLast = latest ? (Date.now() - latest.createdAt.getTime()) / 1000 : Infinity;
    if (sinceLast < OTP_RESEND_COOLDOWN_SECONDS) {
      const wait = Math.ceil(OTP_RESEND_COOLDOWN_SECONDS - sinceLast);
      throw new RateLimitedException(
        wait,
        `We just sent a code. You can ask for another in ${waitText(wait)}.`,
      );
    }

    const code = numericCode(OTP_LENGTH);
    const ttl = input.purpose === 'password_reset' ? PASSWORD_RESET_TTL_SECONDS : OTP_TTL_SECONDS;
    const [, issued] = await this.prisma.$transaction([
      this.prisma.userVerification.updateMany({
        where: { userId: input.userId, purpose: input.purpose, consumedAt: null },
        data: { consumedAt: new Date() },
      }),
      this.prisma.userVerification.create({
        data: {
          userId: input.userId,
          purpose: input.purpose,
          channel: input.channel,
          target: input.target,
          codeHash: hashCode(input.userId, input.purpose, code),
          maxAttempts: OTP_MAX_ATTEMPTS,
          expiresAt: new Date(Date.now() + ttl * 1000),
        },
      }),
    ]);

    const minutes = Math.round(ttl / 60);
    const line =
      input.purpose === 'password_reset'
        ? `Your NearFeeds password reset code is ${code}. It expires in ${minutes} minutes. If you did not ask for it, ignore this message.`
        : `Your NearFeeds verification code is ${code}. It expires in ${minutes} minutes.`;

    try {
      if (input.channel === 'email') {
        await this.mail.send({ to: input.target, subject: SUBJECTS[input.purpose], text: line });
      } else {
        await this.sms.send(input.target, line);
      }
    } catch (error) {
      // Nobody received this code, so it must not start the resend cooldown.
      await this.prisma.userVerification.deleteMany({ where: { id: issued.id } });
      throw error;
    }
  }

  /**
   * Checks a code for the given target. Consumes it on success; counts a
   * failed attempt otherwise. Every failure looks the same to the caller.
   */
  async consume(input: {
    userId: string;
    purpose: VerificationPurpose;
    target: string;
    code: string;
  }): Promise<void> {
    const invalid = new ProblemException(
      HttpStatus.BAD_REQUEST,
      ERROR_CODES.INVALID_CODE,
      'That code is wrong or has expired. Request a new one.',
    );

    const record = await this.prisma.userVerification.findFirst({
      where: {
        userId: input.userId,
        purpose: input.purpose,
        target: input.target,
        consumedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (!record || record.attempts >= record.maxAttempts) throw invalid;

    const matches = safeEqual(record.codeHash, hashCode(input.userId, input.purpose, input.code));
    // Conditional update so concurrent guesses cannot exceed the limit or reuse a code.
    const updated = await this.prisma.userVerification.updateMany({
      where: { id: record.id, consumedAt: null, attempts: { lt: record.maxAttempts } },
      data: matches ? { consumedAt: new Date() } : { attempts: { increment: 1 } },
    });
    if (!matches || updated.count === 0) throw invalid;
  }
}
