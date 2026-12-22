import type { Metadata } from 'next';
import { authOptions, identifierLabel } from '../../../lib/auth-options';
import { ForgotPasswordForm } from './forgot-password-form';

export const metadata: Metadata = { title: 'Reset your password' };

export default async function ForgotPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const options = await authOptions();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Reset your password</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Enter the {options.phoneCodes ? 'email or mobile number' : 'email'} on your account. If it
        is registered, we will send a reset code.
      </p>
      <ForgotPasswordForm label={identifierLabel(options)} next={next} />
    </>
  );
}
