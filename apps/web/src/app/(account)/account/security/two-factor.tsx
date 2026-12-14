'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { Alert, Badge, Button, Field, Input } from '@nearfeeds/ui';
import { mfaConfirmSchema, mfaDisableSchema } from '@nearfeeds/validation';
import QRCode from 'qrcode';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../../lib/api-client';
import { applyApiError } from '../../../../lib/forms';

interface Props {
  status: { enabled: boolean; recoveryCodesLeft: number };
  /** Platform roles cannot turn it off. */
  required: boolean;
  onChange: () => void;
}

type Setup = { secret: string; qr: string };

export function TwoFactor({ status, required, onChange }: Props) {
  const [setup, setSetup] = useState<Setup | null>(null);
  const [recoveryCodes, setRecoveryCodes] = useState<string[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const start = async () => {
    setError(null);
    try {
      const res = await api<{ data: { secret: string; otpauthUri: string } }>('/me/mfa/totp', {
        method: 'POST',
      });
      const qr = await QRCode.toDataURL(res.data.otpauthUri, { margin: 1, width: 200 });
      setSetup({ secret: res.data.secret, qr });
    } catch (e) {
      setError(applyApiError(e, () => undefined, []));
    }
  };

  return (
    <section
      className="rounded-lg border border-border bg-surface p-6"
      aria-labelledby="two-factor"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="two-factor" className="font-semibold">
          Two-factor sign-in
        </h2>
        <Badge tone={status.enabled ? 'success' : 'neutral'}>{status.enabled ? 'On' : 'Off'}</Badge>
      </div>
      <p className="mt-2 text-sm text-muted-foreground">
        Asks for a code from an authenticator app (Google Authenticator, Microsoft Authenticator,
        1Password and others) when you log in.
        {required && !status.enabled
          ? ' Your platform role needs this before admin tools work.'
          : ''}
      </p>
      {error ? (
        <Alert tone="danger" className="mt-4">
          {error}
        </Alert>
      ) : null}

      {recoveryCodes ? (
        <div className="mt-4 space-y-3">
          <Alert tone="warning">
            Save these recovery codes somewhere safe. Each works once if you lose your phone. They
            will not be shown again.
          </Alert>
          <ul
            aria-label="Recovery codes"
            className="grid grid-cols-2 gap-2 font-mono text-sm sm:grid-cols-5"
          >
            {recoveryCodes.map((code) => (
              <li key={code} className="rounded bg-muted px-2 py-1 text-center">
                {code}
              </li>
            ))}
          </ul>
          <Button variant="outline" onClick={() => setRecoveryCodes(null)}>
            I have saved them
          </Button>
        </div>
      ) : status.enabled ? (
        <>
          <p className="mt-3 text-sm">Recovery codes left: {status.recoveryCodesLeft}</p>
          {required ? null : <DisableForm onDone={onChange} />}
        </>
      ) : setup ? (
        <ConfirmForm
          setup={setup}
          onDone={(codes) => {
            setSetup(null);
            setRecoveryCodes(codes);
            onChange();
          }}
        />
      ) : (
        <Button className="mt-4" onClick={() => void start()}>
          Turn on two-factor sign-in
        </Button>
      )}
    </section>
  );
}

function ConfirmForm({ setup, onDone }: { setup: Setup; onDone: (codes: string[]) => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof mfaConfirmSchema>, unknown, z.output<typeof mfaConfirmSchema>>({
    resolver: zodResolver(mfaConfirmSchema),
    defaultValues: { code: '' },
  });
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      const res = await api<{ data: { recoveryCodes: string[] } }>('/me/mfa/totp/confirm', {
        body: values,
      });
      onDone(res.data.recoveryCodes);
    } catch (e) {
      setFormError(applyApiError(e, setError, ['code']));
    }
  });
  return (
    <form onSubmit={onSubmit} noValidate className="mt-4 grid gap-4 sm:grid-cols-[200px_1fr]">
      {/* eslint-disable-next-line @next/next/no-img-element -- data URL generated in the browser */}
      <img
        src={setup.qr}
        alt="QR code to scan with your authenticator app"
        width={200}
        height={200}
      />
      <div className="space-y-4">
        <p className="text-sm">
          Scan the code with your authenticator app, or enter this key:{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 break-all" data-testid="totp-secret">
            {setup.secret}
          </code>
        </p>
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field id="totp-code" label="6-digit code from the app" error={errors.code?.message}>
          <Input
            id="totp-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            aria-invalid={!!errors.code}
            {...register('code')}
          />
        </Field>
        <Button type="submit" disabled={isSubmitting}>
          Confirm and turn on
        </Button>
      </div>
    </form>
  );
}

function DisableForm({ onDone }: { onDone: () => void }) {
  const [formError, setFormError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof mfaDisableSchema>, unknown, z.output<typeof mfaDisableSchema>>({
    resolver: zodResolver(mfaDisableSchema),
    defaultValues: { password: '', code: '' },
  });
  const onSubmit = handleSubmit(async (values) => {
    setFormError(null);
    try {
      await api('/me/mfa/disable', { body: values });
      onDone();
    } catch (e) {
      setFormError(applyApiError(e, setError, ['password', 'code']));
    }
  });
  return (
    <details className="mt-4">
      <summary className="cursor-pointer text-sm font-medium text-danger">
        Turn off two-factor sign-in
      </summary>
      <form onSubmit={onSubmit} noValidate className="mt-3 max-w-sm space-y-3">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field id="disable-password" label="Password" error={errors.password?.message}>
          <Input
            id="disable-password"
            type="password"
            autoComplete="current-password"
            {...register('password')}
          />
        </Field>
        <Field
          id="disable-code"
          label="Authenticator or recovery code"
          error={errors.code?.message}
        >
          <Input id="disable-code" autoComplete="one-time-code" {...register('code')} />
        </Field>
        <Button type="submit" variant="outline" disabled={isSubmitting}>
          Turn off
        </Button>
      </form>
    </details>
  );
}
