import { type CanActivate, type ExecutionContext, HttpStatus, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { CSRF_COOKIE, CSRF_HEADER, ERROR_CODES, SESSION_COOKIE } from '@nearfeeds/constants';
import type { Response } from 'express';
import { safeEqual } from '../common/crypto';
import { ProblemException } from '../common/problem-details';
import type { AuthedRequest } from './auth.types';
import { ALLOW_MFA_PENDING, IS_PUBLIC } from './decorators';
import { SessionService } from './session.service';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

/**
 * Global guard. Every route needs a session unless marked @Public().
 * Also enforces the double-submit CSRF check for browser requests and
 * keeps MFA-pending sessions out of everything but the second step.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly sessions: SessionService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    if (context.getType() !== 'http') return true;
    const req = context.switchToHttp().getRequest<AuthedRequest>();
    const res = context.switchToHttp().getResponse<Response>();
    const cookies = (req.cookies ?? {}) as Record<string, string | undefined>;
    const token = cookies[SESSION_COOKIE];
    const csrfCookie = cookies[CSRF_COOKIE];

    this.sessions.ensureCsrfCookie(res, csrfCookie);
    if (!SAFE_METHODS.has(req.method) && (token || csrfCookie)) {
      const header = req.headers[CSRF_HEADER];
      if (typeof header !== 'string' || !csrfCookie || !safeEqual(header, csrfCookie)) {
        throw new ProblemException(
          HttpStatus.FORBIDDEN,
          ERROR_CODES.CSRF_FAILED,
          'The security token is missing or out of date. Reload the page and try again.',
        );
      }
    }

    const targets = [context.getHandler(), context.getClass()];
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets) ?? false;

    const auth = token ? await this.sessions.resolve(token) : null;
    if (auth) req.auth = auth;
    if (isPublic) return true;

    if (!auth) {
      if (token) this.sessions.clearCookie(res);
      throw new ProblemException(
        HttpStatus.UNAUTHORIZED,
        ERROR_CODES.UNAUTHENTICATED,
        'Please log in.',
      );
    }
    if (auth.mfaEnabled && !auth.mfaVerified) {
      const allowPending =
        this.reflector.getAllAndOverride<boolean>(ALLOW_MFA_PENDING, targets) ?? false;
      if (!allowPending) {
        throw new ProblemException(
          HttpStatus.UNAUTHORIZED,
          ERROR_CODES.MFA_REQUIRED,
          'Enter the code from your authenticator app to finish logging in.',
        );
      }
    }
    return true;
  }
}
