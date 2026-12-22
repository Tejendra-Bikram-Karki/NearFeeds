import { Alert } from '@nearfeeds/ui';
import type { Metadata } from 'next';
import type { Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authOptions, identifierLabel } from '../../../lib/auth-options';
import { safeNext } from '../../../lib/forms';
import { hasLiveSession } from '../../../lib/session';
import { LoginForm } from './login-form';

export const metadata: Metadata = { title: 'Log in' };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ identifier?: string; next?: string; verified?: string; reset?: string }>;
}) {
  const params = await searchParams;
  // Already signed in: go where they were heading instead of showing the form again.
  if (await hasLiveSession()) redirect(safeNext(params.next) as Route);
  const options = await authOptions();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Log in</h1>
      {params.verified ? (
        <Alert tone="success" className="mt-4">
          Your account is confirmed. Log in to continue.
        </Alert>
      ) : null}
      {params.reset ? (
        <Alert tone="success" className="mt-4">
          Your password has been changed. Log in with the new one.
        </Alert>
      ) : null}
      <LoginForm
        initialIdentifier={params.identifier ?? ''}
        label={identifierLabel(options)}
        next={params.next}
      />
      <div className="mt-6 flex flex-wrap justify-between gap-2 text-sm">
        <Link
          href={
            (params.next
              ? `/forgot-password?next=${encodeURIComponent(safeNext(params.next))}`
              : '/forgot-password') as Route
          }
          className="font-medium text-primary hover:underline"
        >
          Forgot password?
        </Link>
        <Link
          href={
            (params.next
              ? `/register?next=${encodeURIComponent(safeNext(params.next))}`
              : '/register') as Route
          }
          className="font-medium text-primary hover:underline"
        >
          Create an account
        </Link>
      </div>
    </>
  );
}
