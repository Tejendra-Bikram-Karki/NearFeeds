import type { Metadata } from 'next';
import { authOptions, identifierLabel } from '../../../lib/auth-options';
import { ResetPasswordForm } from './reset-password-form';

export const metadata: Metadata = { title: 'Choose a new password' };

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string; next?: string; sent?: string }>;
}) {
  const { identifier = '', next, sent } = await searchParams;
  const options = await authOptions();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Choose a new password</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {identifier
          ? `If ${identifier} is registered, a 6-digit code is on its way. `
          : 'Enter the code we sent. '}
        It works for 30 minutes. Choosing a new password signs you out on every device.
      </p>
      <ResetPasswordForm
        initialIdentifier={identifier}
        label={identifierLabel(options)}
        next={next}
        justSent={sent === '1'}
      />
    </>
  );
}
