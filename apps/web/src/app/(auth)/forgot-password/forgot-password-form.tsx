'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { forgotPasswordSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { SubmitButton } from '../../../components/submit-button';
import { api } from '../../../lib/api-client';
import { applyApiError, safeNext } from '../../../lib/forms';

type FormIn = z.input<typeof forgotPasswordSchema>;
type FormOut = z.output<typeof forgotPasswordSchema>;

export function ForgotPasswordForm({ label, next }: { label: string; next?: string | undefined }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { identifier: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/password/forgot', { body: { identifier: values.identifier.value } });
      router.push(
        `/reset-password?sent=1&identifier=${encodeURIComponent(values.identifier.value)}${
          next ? `&next=${encodeURIComponent(safeNext(next))}` : ''
        }` as Route,
      );
    } catch (error) {
      setFormError(applyApiError(error, setError, ['identifier']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field id="identifier" label={label} error={errors.identifier?.message}>
        <Input
          id="identifier"
          autoComplete="username"
          aria-invalid={!!errors.identifier}
          {...register('identifier')}
        />
      </Field>
      <SubmitButton pending={isSubmitting}>Send reset code</SubmitButton>
    </form>
  );
}
