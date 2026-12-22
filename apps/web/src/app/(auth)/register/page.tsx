import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { authOptions } from '../../../lib/auth-options';
import { safeNext } from '../../../lib/forms';
import { hasLiveSession } from '../../../lib/session';
import { RegisterForm } from './register-form';

export const metadata: Metadata = { title: 'Create your account' };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  // Members who are already signed in never need to register again.
  if (await hasLiveSession()) redirect(safeNext(next) as Route);
  const { phoneCodes } = await authOptions();
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">Create your account</h1>
      <p className="mt-2 text-sm text-muted-foreground">
        {phoneCodes
          ? 'Use your email, your phone number, or both. We will send a code to confirm it.'
          : 'Use your email address. We will send a 6-digit code to confirm it.'}
      </p>
      <RegisterForm next={next} phoneCodes={phoneCodes} />
      <p className="mt-6 text-center text-sm text-muted-foreground">
        Already have an account?{' '}
        <Link
          href={(next ? `/login?next=${encodeURIComponent(safeNext(next))}` : '/login') as Route}
          className="font-medium text-primary hover:underline"
        >
          Log in
        </Link>
      </p>
    </>
  );
}
