import type { Request } from 'express';

export interface AuthUser {
  id: string;
  email: string | null;
  phone: string | null;
  fullName: string;
  status: 'pending_verification' | 'active' | 'disabled';
}

export interface AuthContext {
  user: AuthUser;
  sessionId: string;
  /** The account has a confirmed second factor. */
  mfaEnabled: boolean;
  /** This session has passed the second factor. */
  mfaVerified: boolean;
}

export type AuthedRequest = Request & { id?: unknown; auth?: AuthContext };
