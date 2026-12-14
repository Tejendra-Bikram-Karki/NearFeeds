import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { AuthContext, AuthedRequest } from './auth.types';

export const IS_PUBLIC = 'nf:isPublic';
export const ALLOW_MFA_PENDING = 'nf:allowMfaPending';

/** The route works without a session (sign-up, login, health). */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);

/** The route accepts a session that still owes its second factor. */
export const AllowMfaPending = (): MethodDecorator & ClassDecorator =>
  SetMetadata(ALLOW_MFA_PENDING, true);

/** The signed-in user's context, set by the AuthGuard. */
export const Auth = createParamDecorator((_: unknown, ctx: ExecutionContext): AuthContext => {
  const req = ctx.switchToHttp().getRequest<AuthedRequest>();
  if (!req.auth) throw new Error('Auth context missing: route is not behind the AuthGuard');
  return req.auth;
});
