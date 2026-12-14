'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH } from '@nearfeeds/constants';
import { Alert, Button, Field, Input } from '@nearfeeds/ui';
import { changePasswordSchema } from '@nearfeeds/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../../lib/api-client';
import { applyApiError } from '../../../../lib/forms';

export function ChangePassword({ onChanged }: { onChanged: () => void }) {
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof changePasswordSchema>, unknown, z.output<typeof changePasswordSchema>>(
    {
      resolver: zodResolver(changePasswordSchema),
      defaultValues: { currentPassword: '', newPassword: '' },
    },
  );
  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      await api('/me/password', { body: values });
      reset();
      setMessage({
        tone: 'success',
        text: 'Password changed. Other devices have been signed out.',
      });
      onChanged();
    } catch (e) {
      const text = applyApiError(e, setError, ['currentPassword', 'newPassword']);
      if (text) setMessage({ tone: 'danger', text });
    }
  });
  return (
    <section className="rounded-lg border border-border bg-surface p-6" aria-labelledby="password">
      <h2 id="password" className="font-semibold">
        Password
      </h2>
      <form onSubmit={onSubmit} noValidate className="mt-4 max-w-sm space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <Field
          id="currentPassword"
          label="Current password"
          error={errors.currentPassword?.message}
        >
          <Input
            id="currentPassword"
            type="password"
            autoComplete="current-password"
            {...register('currentPassword')}
          />
        </Field>
        <Field
          id="newPassword"
          label="New password"
          hint={`At least ${PASSWORD_MIN_LENGTH} characters.`}
          error={errors.newPassword?.message}
        >
          <Input
            id="newPassword"
            type="password"
            autoComplete="new-password"
            {...register('newPassword')}
          />
        </Field>
        <Button type="submit" disabled={isSubmitting}>
          Change password
        </Button>
      </form>
    </section>
  );
}
