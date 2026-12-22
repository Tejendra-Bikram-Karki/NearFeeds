'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { verifyCodeSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { ResendCode } from '../../../components/resend-code';
import { SubmitButton } from '../../../components/submit-button';
import { api } from '../../../lib/api-client';
import { applyApiError, safeNext } from '../../../lib/forms';

type FormIn = z.input<typeof verifyCodeSchema>;
type FormOut = z.output<typeof verifyCodeSchema>;

export function VerifyForm({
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
    resolver: zodResolver(verifyCodeSchema),
    defaultValues: { identifier: initialIdentifier, code: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/verification/confirm', {
        body: { identifier: values.identifier.value, code: values.code },
      });
      router.push(
        `/login?verified=1&identifier=${encodeURIComponent(values.identifier.value)}${
          next ? `&next=${encodeURIComponent(safeNext(next))}` : ''
        }` as Route,
      );
    } catch (error) {
      setFormError(applyApiError(error, setError, ['identifier', 'code']));
    }
  });

  const resend = async () => {
    setFormError(null);
    setNotice(null);
    try {
      await api('/auth/verification/send', { body: { identifier: getValues('identifier') } });
      setNotice('If that account is waiting for a code, a new one is on its way.');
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
      <Field id="code" label="Verification code" error={errors.code?.message}>
        <Input
          id="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          maxLength={9}
          aria-invalid={!!errors.code}
          {...register('code')}
        />
      </Field>
      <SubmitButton pending={isSubmitting}>Confirm</SubmitButton>
      <ResendCode justSent={justSent} onSend={resend} />
    </form>
  );
}
