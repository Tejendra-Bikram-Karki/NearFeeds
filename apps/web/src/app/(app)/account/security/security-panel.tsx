'use client';

import { ERROR_CODES } from '@nearfeeds/constants';
import { Alert, Badge, Button } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api, type CurrentUser } from '../../../../lib/api-client';
import { ChangePassword } from './change-password';
import { TwoFactor } from './two-factor';
import { useApi } from '../../../../lib/use-api';

interface SessionRow {
  id: string;
  ip: string | null;
  userAgent: string | null;
  createdAt: string;
  lastSeenAt: string;
  current: boolean;
}

interface LoginRow {
  id: string;
  outcome: string;
  ip: string | null;
  userAgent: string | null;
  occurredAt: string;
}

const OUTCOME_LABEL: Record<string, string> = {
  success: 'Signed in',
  invalid_credentials: 'Wrong password',
  not_verified: 'Not confirmed',
  disabled: 'Account disabled',
  rate_limited: 'Too many attempts',
  mfa_required: 'Password accepted, code asked',
  mfa_failed: 'Wrong two-factor code',
};

const when = (iso: string) =>
  new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kathmandu',
  }).format(new Date(iso));

function device(userAgent: string | null): string {
  if (!userAgent) return 'Unknown device';
  const browser = /Edg\//.test(userAgent)
    ? 'Edge'
    : /Chrome\//.test(userAgent)
      ? 'Chrome'
      : /Firefox\//.test(userAgent)
        ? 'Firefox'
        : /Safari\//.test(userAgent)
          ? 'Safari'
          : 'Browser';
  const os = /Android/.test(userAgent)
    ? 'Android'
    : /iPhone|iPad/.test(userAgent)
      ? 'iOS'
      : /Windows/.test(userAgent)
        ? 'Windows'
        : /Mac OS/.test(userAgent)
          ? 'macOS'
          : /Linux/.test(userAgent)
            ? 'Linux'
            : 'Unknown OS';
  return `${browser} on ${os}`;
}

export function SecurityPanel() {
  const router = useRouter();
  const me = useApi<CurrentUser>('/me');
  const sessions = useApi<SessionRow[]>('/me/sessions');
  const history = useApi<LoginRow[]>('/me/login-history');

  const authError = me.error?.code;
  useEffect(() => {
    if (authError === ERROR_CODES.UNAUTHENTICATED) router.replace('/login?next=/account/security');
    if (authError === ERROR_CODES.MFA_REQUIRED) {
      router.replace('/login/two-factor?next=/account/security' as Route);
    }
  }, [authError, router]);

  if (me.error && !authError)
    return (
      <Alert tone="danger" className="mt-6">
        {me.error.message}
      </Alert>
    );
  if (!me.data) return <p className="mt-6 text-sm text-muted-foreground">Loading...</p>;

  const revoke = async (id: string) => {
    await api(`/me/sessions/${id}`, { method: 'DELETE' });
    sessions.reload();
  };
  const revokeOthers = async () => {
    await api('/me/sessions/revoke-others', { method: 'POST' });
    sessions.reload();
  };

  return (
    <div className="mt-6 space-y-6">
      <section className="rounded-lg border border-border bg-surface p-6">
        <h2 className="font-semibold">Your account</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
          <dt className="text-muted-foreground">Name</dt>
          <dd>{me.data.fullName}</dd>
          {me.data.email ? (
            <>
              <dt className="text-muted-foreground">Email</dt>
              <dd className="flex items-center gap-2">
                {me.data.email}
                <Badge tone={me.data.emailVerifiedAt ? 'success' : 'warning'}>
                  {me.data.emailVerifiedAt ? 'Confirmed' : 'Not confirmed'}
                </Badge>
              </dd>
            </>
          ) : null}
          {me.data.phone ? (
            <>
              <dt className="text-muted-foreground">Mobile</dt>
              <dd className="flex items-center gap-2">
                {me.data.phone}
                <Badge tone={me.data.phoneVerifiedAt ? 'success' : 'warning'}>
                  {me.data.phoneVerifiedAt ? 'Confirmed' : 'Not confirmed'}
                </Badge>
              </dd>
            </>
          ) : null}
          {me.data.platformRoles.length ? (
            <>
              <dt className="text-muted-foreground">Platform roles</dt>
              <dd>{me.data.platformRoles.join(', ')}</dd>
            </>
          ) : null}
        </dl>
      </section>

      <TwoFactor
        status={me.data.mfa}
        required={me.data.platformRoles.length > 0}
        onChange={me.reload}
      />

      <ChangePassword onChanged={sessions.reload} />

      <section
        className="rounded-lg border border-border bg-surface p-6"
        aria-labelledby="sessions"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="sessions" className="font-semibold">
            Where you are signed in
          </h2>
          {sessions.data && sessions.data.length > 1 ? (
            <Button variant="outline" size="sm" onClick={() => void revokeOthers()}>
              Sign out other devices
            </Button>
          ) : null}
        </div>
        <ul className="mt-4 divide-y divide-border">
          {(sessions.data ?? []).map((s) => (
            <li
              key={s.id}
              className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
            >
              <div>
                <p className="font-medium">
                  {device(s.userAgent)}{' '}
                  {s.current ? <Badge tone="success">This device</Badge> : null}
                </p>
                <p className="text-muted-foreground">
                  {s.ip ?? 'Unknown IP'} · last active {when(s.lastSeenAt)}
                </p>
              </div>
              {s.current ? null : (
                <Button variant="ghost" size="sm" onClick={() => void revoke(s.id)}>
                  Sign out
                </Button>
              )}
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-lg border border-border bg-surface p-6" aria-labelledby="history">
        <h2 id="history" className="font-semibold">
          Recent sign-in activity
        </h2>
        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="text-muted-foreground">
              <tr>
                <th className="py-2 pr-4 font-medium">When</th>
                <th className="py-2 pr-4 font-medium">What happened</th>
                <th className="py-2 pr-4 font-medium">Device</th>
                <th className="py-2 font-medium">IP</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {(history.data ?? []).map((e) => (
                <tr key={e.id}>
                  <td className="py-2 pr-4 whitespace-nowrap">{when(e.occurredAt)}</td>
                  <td className="py-2 pr-4">{OUTCOME_LABEL[e.outcome] ?? e.outcome}</td>
                  <td className="py-2 pr-4">{device(e.userAgent)}</td>
                  <td className="py-2">{e.ip ?? '-'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
