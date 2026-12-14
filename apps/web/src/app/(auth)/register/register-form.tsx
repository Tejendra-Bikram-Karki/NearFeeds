'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { PASSWORD_MIN_LENGTH } from '@nearfeeds/constants';
import { Alert, Field, Input } from '@nearfeeds/ui';
import { registerSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { SubmitButton } from '../../../components/submit-button';
import { api } from '../../../lib/api-client';
import { applyApiError } from '../../../lib/forms';

type FormIn = z.input<typeof registerSchema>;
type FormOut = z.output<typeof registerSchema>;

export function RegisterForm() {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: '', email: '', phone: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/auth/register', { body: values });
      const identifier = values.email ?? values.phone ?? '';
      router.push(`/verify?identifier=${encodeURIComponent(identifier)}` as Route);
    } catch (error) {
      setFormError(applyApiError(error, setError, ['fullName', 'email', 'phone', 'password']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <Field id="fullName" label="Full name" error={errors.fullName?.message}>
        <Input
          id="fullName"
          autoComplete="name"
          aria-invalid={!!errors.fullName}
          {...register('fullName')}
        />
      </Field>
      <Field id="email" label="Email" error={errors.email?.message}>
        <Input
          id="email"
          type="email"
          autoComplete="email"
          inputMode="email"
          aria-invalid={!!errors.email}
          {...register('email')}
        />
      </Field>
      <Field
        id="phone"
        label="Mobile number"
        hint="Optional if you gave an email. Nepali numbers need no +977."
        error={errors.phone?.message}
      >
        <Input
          id="phone"
          type="tel"
          autoComplete="tel"
          inputMode="tel"
          placeholder="98XXXXXXXX"
          aria-invalid={!!errors.phone}
          {...register('phone')}
        />
      </Field>
      <Field
        id="password"
        label="Password"
        hint={`At least ${PASSWORD_MIN_LENGTH} characters. A short sentence works well.`}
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
      <SubmitButton pending={isSubmitting}>Create account</SubmitButton>
    </form>
  );
}
