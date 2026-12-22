import { serverData } from './server-api';

export interface AuthOptions {
  /** Phone numbers can be confirmed by text message, so they work for signing in. */
  phoneCodes: boolean;
}

/** Which sign-in methods to offer. Email always works, so that is the fallback. */
export async function authOptions(): Promise<AuthOptions> {
  return (await serverData<AuthOptions>('/auth/options')) ?? { phoneCodes: false };
}

/** The label of the box that takes an email, or a phone number where those work. */
export const identifierLabel = ({ phoneCodes }: AuthOptions) =>
  phoneCodes ? 'Email or mobile number' : 'Email';
