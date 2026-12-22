'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { countryOptions, ERROR_CODES, PASSWORD_MIN_LENGTH } from '@nearfeeds/constants';
import { Alert, Field, Input, Select } from '@nearfeeds/ui';
import { callingCode, phoneForCountry, registerSchema } from '@nearfeeds/validation';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { SubmitButton } from '../../../components/submit-button';
import { ApiError, api } from '../../../lib/api-client';
import { applyApiError, safeNext } from '../../../lib/forms';
import { browserCountry, browserTimeZone } from '../../../lib/geo';

type FormIn = z.input<typeof registerSchema>;
type FormOut = z.output<typeof registerSchema>;

export function RegisterForm({
  next,
  phoneCodes,
}: {
  next?: string | undefined;
  /** Whether a phone number alone is enough (it can be confirmed by text message). */
  phoneCodes: boolean;
}) {
  const router = useRouter();
  const [formError, setFormError] = useState<string | null>(null);
  /** Someone already uses this email or number: offer the ways in. */
  const [taken, setTaken] = useState<string | null>(null);
  const [phoneCountry, setPhoneCountry] = useState('');
  // Filled in after the page opens: the server and the browser can spell a country
  // differently, and a mismatch makes React rebuild the form while people type.
  const [phoneCountries, setPhoneCountries] = useState<
    { code: string; name: string; dial: string | null }[]
  >([]);
  useEffect(() => {
    queueMicrotask(() => {
      setPhoneCountries(
        countryOptions()
          .map((c) => ({ ...c, dial: callingCode(c.code) }))
          .filter((c) => c.dial),
      );
      const guess = browserCountry();
      if (guess) setPhoneCountry((c) => c || guess);
    });
  }, []);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    // Local numbers are read in the chosen country before the schema checks them.
    resolver: (values, context, options) =>
      zodResolver(registerSchema)(
        {
          ...values,
          phone: phoneForCountry(values.phone ?? '', phoneCountry),
          timeZone: browserTimeZone() ?? undefined,
        },
        context,
        options,
      ),
    defaultValues: { fullName: '', email: '', phone: '', password: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    setTaken(null);
    if (!phoneCodes && !values.email) {
      setError('email', { message: 'Enter your email address.' }, { shouldFocus: true });
      return;
    }
    try {
      const res = await api<{ data: { delivered: boolean } }>('/auth/register', { body: values });
      const identifier = values.email ?? values.phone ?? '';
      const then = next ? `&next=${encodeURIComponent(safeNext(next))}` : '';
      router.push(
        `/verify?sent=${res.data.delivered ? 1 : 0}&identifier=${encodeURIComponent(identifier)}${then}` as Route,
      );
    } catch (error) {
      if (error instanceof ApiError && error.code === ERROR_CODES.ALREADY_REGISTERED) {
        setTaken(values.email ?? values.phone ?? '');
      }
      setFormError(applyApiError(error, setError, ['fullName', 'email', 'phone', 'password']));
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="mt-6 space-y-4">
      {formError ? (
        <Alert tone="danger">
          {formError}{' '}
          {taken !== null ? (
            <>
              <Link
                href={
                  `/login?identifier=${encodeURIComponent(taken)}${
                    next ? `&next=${encodeURIComponent(safeNext(next))}` : ''
                  }` as Route
                }
                className="font-medium underline"
              >
                Log in instead
              </Link>
              {' or '}
              <Link href="/forgot-password" className="font-medium underline">
                reset your password
              </Link>
              .
            </>
          ) : null}
        </Alert>
      ) : null}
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
        label={phoneCodes ? 'Mobile number' : 'Mobile number (optional)'}
        hint={
          phoneCodes
            ? 'Optional if you gave an email. Pick your country, then type your number.'
            : 'Pick your country, then type your number.'
        }
        error={errors.phone?.message}
      >
        <div className="flex gap-2">
          <Select
            aria-label="Phone country"
            className="w-36 shrink-0"
            value={phoneCountry}
            onChange={(e) => setPhoneCountry(e.target.value)}
          >
            <option value="">Code…</option>
            {phoneCountries.map((c) => (
              <option key={c.code} value={c.code}>
                {c.name} ({c.dial})
              </option>
            ))}
          </Select>
          <Input
            id="phone"
            type="tel"
            autoComplete="tel"
            inputMode="tel"
            aria-invalid={!!errors.phone}
            {...register('phone')}
          />
        </div>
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
