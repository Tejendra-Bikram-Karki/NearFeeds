import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { AccessService } from '../access/access.service';
import { AdminController } from '../access/admin.controller';
import { AdminService } from '../access/admin.service';
import { PermissionsGuard } from '../access/permissions.guard';
import { RateLimitService } from '../common/rate-limit.service';
import { AccountController } from './account.controller';
import { AuthController } from './auth.controller';
import { AuthGuard } from './auth.guard';
import { AuthService } from './auth.service';
import { MfaService } from './mfa.service';
import { PasswordService } from './password.service';
import { SessionService } from './session.service';
import { VerificationService } from './verification.service';

/**
 * Identity (accounts, sessions, verification, MFA) and platform access
 * control. Guards are global: AuthGuard first, then PermissionsGuard.
 */
@Module({
  controllers: [AuthController, AccountController, AdminController],
  providers: [
    AuthService,
    PasswordService,
    SessionService,
    VerificationService,
    MfaService,
    RateLimitService,
    AccessService,
    AdminService,
    { provide: APP_GUARD, useClass: AuthGuard },
    { provide: APP_GUARD, useClass: PermissionsGuard },
  ],
  exports: [AccessService, SessionService, AuthService, MfaService, RateLimitService],
})
export class IdentityModule {}
