import type { Metadata } from 'next';
import { VerifyForm } from './verify-form';

export const metadata: Metadata = { title: 'Confirm your account' };

export default async function VerifyPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string; next?: string }>;
}) {
  const { identifier = '', next } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Enter your code</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        We sent a 6-digit code{identifier ? ` to ${identifier}` : ''}. It expires in 10 minutes.
      </p>
      <VerifyForm initialIdentifier={identifier} next={next} />
    </>
  );
}
