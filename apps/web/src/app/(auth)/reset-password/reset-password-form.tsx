'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH } from '@nearfeeds/constants';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { resetPasswordSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { ResendCode } from '../../../components/resend-code';
import { SubmitButton } from '../../../components/submit-button';
import { api } from '../../../lib/api-client';
import { applyApiError, safeNext } from '../../../lib/forms';

type FormIn = z.input<typeof resetPasswordSchema>;
type FormOut = z.output<typeof resetPasswordSchema>;

export function ResetPasswordForm({
  initialIdentifier,
  label,
  next,
  justSent,
}: {
  initialIdentifier: string;
  label: string;
  next?: string | undefined;
  justSent: boolean;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { identifier: initialIdentifier, code: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/password/reset', {
        body: { ...values, identifier: values.identifier.value },
      });
      router.push(
        `/login?reset=1&identifier=${encodeURIComponent(values.identifier.value)}${
          next ? `&next=${encodeURIComponent(safeNext(next))}` : ''
        }` as Route,
      );
    } catch (error) {
      setFormError(applyApiError(error, setError, ['identifier', 'code', 'password']));
    }
  });

  const resend = async () => {
    setFormError(null);
    setNotice(null);
    try {
      await api('/auth/password/forgot', { body: { identifier: getValues('identifier') } });
      setNotice('If that account is registered, a new code is on its way.');
      return true;
    } catch (error) {
      setFormError(applyApiError(error, setError, ['identifier']));
      return false;
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      {notice ? <Alert tone="success">{notice}</Alert> : null}
      <Field id="identifier" label={label} error={errors.identifier?.message}>
        <Input
          id="identifier"
          autoComplete="username"
          aria-invalid={!!errors.identifier}
          {...register('identifier')}
        />
      </Field>
      <Field id="code" label="Reset code" error={errors.code?.message}>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={9}
          aria-invalid={!!errors.code}
          {...register('code')}
        />
      </Field>
      <Field
        id="password"
        label="New password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
        error={errors.password?.message}
      >
        <Input
          id="password"
          type="password"
          autoComplete="new-password"
          aria-invalid={!!errors.password}
          {...register('password')}
        />
      </Field>
      <SubmitButton pending={isSubmitting}>Change password</SubmitButton>
      <ResendCode justSent={justSent} onSend={resend} />
      <p className="text-center text-sm text-muted-foreground">
        Still nothing? We only send a code if the account exists. Check the spelling, or{' '}
        <Link href="/register" className="font-medium text-primary underline">
          create an account
        </Link>
        .
      </p>
    </form>
  );
}
