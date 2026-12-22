import type { Metadata } from 'next';
import { authOptions, identifierLabel } from '../../../lib/auth-options';
import { VerifyForm } from './verify-form';

export const metadata: Metadata = { title: 'Confirm your account' };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string; next?: string; sent?: string }>;
}) {
  const { identifier = '', next, sent } = await searchParams;
  const options = await authOptions();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Enter your code</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {sent === '0'
          ? 'Your account is ready, but we could not send your code just now. Wait a minute, then press "Send a new code".'
          : `Enter the 6-digit code we sent${identifier ? ` to ${identifier}` : ''}. It expires in 10 minutes.`}
      </p>
      <VerifyForm
        initialIdentifier={identifier}
        label={identifierLabel(options)}
        next={next}
        justSent={sent === '1'}
      />
    </>
  );
}
