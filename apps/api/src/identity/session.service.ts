import { Inject, Injectable } from '@nestjs/common';
import {
  CSRF_COOKIE,
  MFA_PENDING_TTL_SECONDS,
  SESSION_ABSOLUTE_TTL_SECONDS,
  SESSION_COOKIE,
  SESSION_IDLE_TTL_SECONDS,
  SESSION_TOUCH_INTERVAL_SECONDS,
} from '@nearfeeds/constants';
import type { PrismaClient } from '@nearfeeds/database';
import type { CookieOptions, Response } from 'express';
import { randomToken, sha256Hex } from '../common/crypto';
import type { RequestMeta } from '../common/request-context';
import { API_CONFIG } from '../config/config.module';
import type { ApiEnv } from '../config/env';
import { PRISMA } from '../infrastructure/database.module';
import type { AuthContext } from './auth.types';

type Db = Pick<PrismaClient, 'userSession'>;

/**
 * Opaque server-side sessions. The cookie holds a random token; the
 * database holds only its SHA-256, so a database leak yields no sessions.
 */
@Injectable()
export class SessionService {
  private readonly secure: boolean;

  constructor(
    @Inject(PRISMA) private readonly prisma: PrismaClient,
    @Inject(API_CONFIG) config: ApiEnv,
  ) {
    this.secure = config.SESSION_COOKIE_SECURE ?? config.NODE_ENV === 'production';
  }

  async create(
    userId: string,
    meta: RequestMeta,
    options: { mfaPending: boolean; mfaVerified?: boolean },
  ): Promise<{ token: string; sessionId: string; expiresAt: Date }> {
    const token = randomToken();
    const ttl = options.mfaPending ? MFA_PENDING_TTL_SECONDS : SESSION_IDLE_TTL_SECONDS;
    const expiresAt = new Date(Date.now() + ttl * 1000);
    const session = await this.prisma.userSession.create({
      data: {
        userId,
        tokenHash: sha256Hex(token),
        ip: meta.ip,
        userAgent: meta.userAgent,
        expiresAt,
        mfaVerifiedAt: options.mfaVerified ? new Date() : null,
      },
    });
    return { token, sessionId: session.id, expiresAt };
  }

  /** Resolves a cookie token to its user, or null when unknown, expired or revoked. */
  async resolve(token: string): Promise<AuthContext | null> {
    const session = await this.prisma.userSession.findUnique({
      where: { tokenHash: sha256Hex(token) },
      include: {
        user: {
          select: {
            id: true,
            email: true,
            phone: true,
            fullName: true,
            status: true,
            mfaFactors: { where: { confirmedAt: { not: null } }, select: { id: true } },
          },
        },
      },
    });
    if (!session || session.revokedAt || session.expiresAt <= new Date()) return null;
    if (session.user.status !== 'active') return null;

    const mfaEnabled = session.user.mfaFactors.length > 0;
    const mfaVerified = session.mfaVerifiedAt !== null;
    if (mfaVerified || !mfaEnabled) await this.touch(session);

    const { mfaFactors: _ignored, ...user } = session.user;
    return { user, sessionId: session.id, mfaEnabled, mfaVerified };
  }

  /** Sliding expiry, written at most every few minutes, capped at the absolute lifetime. */
  private async touch(session: { id: string; lastSeenAt: Date; createdAt: Date }): Promise<void> {
    const now = Date.now();
    if (now - session.lastSeenAt.getTime() < SESSION_TOUCH_INTERVAL_SECONDS * 1000) return;
    const cap = session.createdAt.getTime() + SESSION_ABSOLUTE_TTL_SECONDS * 1000;
    await this.prisma.userSession.update({
      where: { id: session.id },
      data: {
        lastSeenAt: new Date(now),
        expiresAt: new Date(Math.min(now + SESSION_IDLE_TTL_SECONDS * 1000, cap)),
      },
    });
  }

  /** Marks the current session as having passed two-factor sign-in. */
  async markMfaVerified(sessionId: string): Promise<void> {
    await this.prisma.userSession.update({
      where: { id: sessionId },
      data: { mfaVerifiedAt: new Date() },
    });
  }

  async revoke(sessionId: string, reason: string, db: Db = this.prisma): Promise<void> {
    await db.userSession.updateMany({
      where: { id: sessionId, revokedAt: null },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
  }

  /** Revokes every active session of a user, optionally keeping one. */
  async revokeAll(
    userId: string,
    reason: string,
    options: { exceptSessionId?: string; db?: Db } = {},
  ): Promise<number> {
    const result = await (options.db ?? this.prisma).userSession.updateMany({
      where: {
        userId,
        revokedAt: null,
        ...(options.exceptSessionId ? { id: { not: options.exceptSessionId } } : {}),
      },
      data: { revokedAt: new Date(), revokedReason: reason },
    });
    return result.count;
  }

  listActive(userId: string) {
    return this.prisma.userSession.findMany({
      where: { userId, revokedAt: null, expiresAt: { gt: new Date() } },
      select: {
        id: true,
        ip: true,
        userAgent: true,
        createdAt: true,
        lastSeenAt: true,
        mfaVerifiedAt: true,
      },
      orderBy: { lastSeenAt: 'desc' },
      take: 50,
    });
  }

  setCookie(res: Response, token: string, expiresAt: Date): void {
    res.cookie(SESSION_COOKIE, token, { ...this.cookieBase(), httpOnly: true, expires: expiresAt });
    this.ensureCsrfCookie(res, undefined, true);
  }

  clearCookie(res: Response): void {
    res.clearCookie(SESSION_COOKIE, { ...this.cookieBase(), httpOnly: true });
  }

  /**
   * Double-submit CSRF token: readable by the web app's JavaScript, echoed in
   * the x-csrf-token header on unsafe requests. Rotated at every login.
   */
  ensureCsrfCookie(res: Response, current: string | undefined, rotate = false): void {
    if (current && !rotate) return;
    res.cookie(CSRF_COOKIE, randomToken(24), { ...this.cookieBase(), httpOnly: false });
  }

  private cookieBase(): CookieOptions {
    return { secure: this.secure, sameSite: 'lax', path: '/' };
  }
}
