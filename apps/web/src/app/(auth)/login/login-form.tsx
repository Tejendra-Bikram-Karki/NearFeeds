'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ERROR_CODES } from '@nearfeeds/constants';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { loginSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { SubmitButton } from '../../../components/submit-button';
import { ApiError, api } from '../../../lib/api-client';
import { applyApiError, safeNext } from '../../../lib/forms';
import { fullLoad } from '../../../lib/full-load';

type FormIn = z.input<typeof loginSchema>;
type FormOut = z.output<typeof loginSchema>;

export function LoginForm({
  initialIdentifier,
  label,
  next,
}: {
  initialIdentifier: string;
  label: string;
  next?: string | undefined;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  /** Signed in; the next page is loading. */
  const [leaving, setLeaving] = useState(false);
  const [unverified, setUnverified] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(loginSchema),
    defaultValues: { identifier: initialIdentifier, password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setUnverified(null);
    try {
      const res = await api<{ data: { status: 'authenticated' | 'mfa_required' } }>('/auth/login', {
        body: { identifier: values.identifier.value, password: values.password },
      });
      const destination = safeNext(next);
      if (res.data.status === 'mfa_required') {
        router.push(`/login/two-factor?next=${encodeURIComponent(destination)}` as Route);
      } else {
        setLeaving(true);
        fullLoad(destination);
      }
    } catch (error) {
      if (error instanceof ApiError && error.code === ERROR_CODES.ACCOUNT_NOT_VERIFIED) {
        // The API has just emailed a fresh code (or says why it could not).
        setUnverified(values.identifier.value);
      }
      setFormError(applyApiError(error, setError, ['identifier', 'password']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? (
        <Alert tone="danger">
          {formError}{' '}
          {unverified ? (
            <Link
              href={
                `/verify?identifier=${encodeURIComponent(unverified)}${
                  next ? `&next=${encodeURIComponent(safeNext(next))}` : ''
                }` as Route
              }
              className="font-medium underline"
            >
              Enter the code
            </Link>
          ) : null}
        </Alert>
      ) : null}
      <Field id="identifier" label={label} error={errors.identifier?.message}>
        <Input
          id="identifier"
          autoComplete="username"
          aria-invalid={!!errors.identifier}
          {...register('identifier')}
        />
      </Field>
      <Field id="password" label="Password" error={errors.password?.message}>
        <Input
          id="password"
          type="password"
          autoComplete="current-password"
          aria-invalid={!!errors.password}
          {...register('password')}
        />
      </Field>
      <SubmitButton pending={isSubmitting || leaving}>Log in</SubmitButton>
    </form>
  );
}
