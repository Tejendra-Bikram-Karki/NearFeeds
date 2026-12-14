import type { Metadata } from 'next';
import { TwoFactorForm } from './two-factor-form';

export const metadata: Metadata = { title: 'Two-factor sign-in' };

export default async function TwoFactorPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Two-factor sign-in</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        Enter the 6-digit code from your authenticator app, or one of your recovery codes.
      </p>
      <TwoFactorForm next={next} />
    </>
  );
}
