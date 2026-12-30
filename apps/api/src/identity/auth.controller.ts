import { Body, Controller, Get, HttpCode, HttpStatus, Post, Req, Res } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import {
  forgotPasswordSchema,
  loginSchema,
  mfaVerifySchema,
  registerSchema,
  resetPasswordSchema,
  sendCodeSchema,
  verifyCodeSchema,
} from '@nearfeeds/validation';
import type { Response } from 'express';
import type { z } from 'zod';
import { requestMeta } from '../common/request-context';
import { ZodPipe } from '../common/zod-body.pipe';
import { AuthService } from './auth.service';
import type { AuthContext, AuthedRequest, AuthUser } from './auth.types';
import { AllowMfaPending, Auth, Public } from './decorators';
import { SessionService } from './session.service';

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly sessions: SessionService,
  ) {}

  /** Which sign-in methods work here (phone codes need an SMS provider). */
  @Public()
  @Get('options')
  options(): { data: { phoneCodes: boolean } } {
    return { data: this.auth.options() };
  }

  /** Creates an account and sends verification codes to each contact given. */
  @Public()
  @Post('register')
  @HttpCode(HttpStatus.ACCEPTED)
  async register(
    @Body(new ZodPipe(registerSchema)) body: z.output<typeof registerSchema>,
    @Req() req: AuthedRequest,
  ): Promise<{ data: { channels: ('email' | 'sms')[]; delivered: boolean } }> {
    return { data: await this.auth.register(body, requestMeta(req)) };
  }

  /** Sends (or re-sends) a verification code to an email or phone. */
  @Public()
  @Post('verification/send')
  @HttpCode(HttpStatus.ACCEPTED)
  async sendCode(
    @Body(new ZodPipe(sendCodeSchema)) body: z.output<typeof sendCodeSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.auth.sendVerificationCode(body.identifier, requestMeta(req));
  }

  /** Confirms an email or phone with its code; activates a new account. */
  @Public()
  @Post('verification/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  async confirmCode(
    @Body(new ZodPipe(verifyCodeSchema)) body: z.output<typeof verifyCodeSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.auth.verifyContact(body.identifier, body.code, requestMeta(req));
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  async login(
    @Body(new ZodPipe(loginSchema)) body: z.output<typeof loginSchema>,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: { status: 'authenticated'; user: AuthUser } | { status: 'mfa_required' } }> {
    if (req.auth) await this.auth.logout(req.auth, requestMeta(req));
    const result = await this.auth.login(body.identifier, body.password, requestMeta(req));
    this.sessions.setCookie(res, result.token, result.expiresAt);
    return {
      data:
        result.status === 'authenticated'
          ? { status: 'authenticated', user: result.user }
          : { status: 'mfa_required' },
    };
  }

  /** Second step of login for accounts with two-factor sign-in. */
  @AllowMfaPending()
  @Post('mfa/verify')
  @HttpCode(HttpStatus.OK)
  async verifyMfa(
    @Body(new ZodPipe(mfaVerifySchema)) body: z.output<typeof mfaVerifySchema>,
    @Auth() auth: AuthContext,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<{ data: { status: 'authenticated'; user: AuthUser } }> {
    const result = await this.auth.completeMfa(auth, body.code, requestMeta(req));
    this.sessions.setCookie(res, result.token, result.expiresAt);
    return { data: { status: 'authenticated', user: result.user } };
  }

  @AllowMfaPending()
  @Post('logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  async logout(
    @Auth() auth: AuthContext,
    @Req() req: AuthedRequest,
    @Res({ passthrough: true }) res: Response,
  ): Promise<void> {
    await this.auth.logout(auth, requestMeta(req));
    this.sessions.clearCookie(res);
  }

  /** 202 whether or not the account exists; 503 when the code cannot be sent. */
  @Public()
  @Post('password/forgot')
  @HttpCode(HttpStatus.ACCEPTED)
  async forgotPassword(
    @Body(new ZodPipe(forgotPasswordSchema)) body: z.output<typeof forgotPasswordSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.auth.requestPasswordReset(body.identifier, requestMeta(req));
  }

  /** Sets a new password with the emailed or texted code; signs out everywhere. */
  @Public()
  @Post('password/reset')
  @HttpCode(HttpStatus.NO_CONTENT)
  async resetPassword(
    @Body(new ZodPipe(resetPasswordSchema)) body: z.output<typeof resetPasswordSchema>,
    @Req() req: AuthedRequest,
  ): Promise<void> {
    await this.auth.resetPassword(body.identifier, body.code, body.password, requestMeta(req));
  }
}
