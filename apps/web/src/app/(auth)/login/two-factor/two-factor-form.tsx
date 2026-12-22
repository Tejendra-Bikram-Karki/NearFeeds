'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { ERROR_CODES } from '@nearfeeds/constants';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { mfaVerifySchema } from '@nearfeeds/validation';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { SubmitButton } from '../../../../components/submit-button';
import { ApiError, api } from '../../../../lib/api-client';
import { applyApiError, safeNext } from '../../../../lib/forms';
import { fullLoad } from '../../../../lib/full-load';

type FormIn = z.input<typeof mfaVerifySchema>;
type FormOut = z.output<typeof mfaVerifySchema>;

export function TwoFactorForm({ next }: { next?: string | undefined }) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  /** Signed in; the next page is loading. */
  const [leaving, setLeaving] = useState(false);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(mfaVerifySchema),
    defaultValues: { code: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/mfa/verify', { body: values });
      setLeaving(true);
      fullLoad(safeNext(next));
    } catch (error) {
      if (error instanceof ApiError && error.code === ERROR_CODES.UNAUTHENTICATED) {
        router.push('/login');
        return;
      }
      setFormError(applyApiError(error, setError, ['code']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field id="code" label="Authentication code" error={errors.code?.message}>
        <Input
          id="code"
          autoComplete="one-time-code"
          autoFocus
          aria-invalid={!!errors.code}
          {...register('code')}
        />
      </Field>
      <SubmitButton pending={isSubmitting || leaving}>Verify</SubmitButton>
    </form>
  );
}
