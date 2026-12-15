'use client';

import { Alert, Card, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api, type CurrentUser } from '@/lib/api-client';
import { useApi } from '@/lib/use-api';

/** Personal settings: employer mode, and links to security and profile. */
export function AccountSettings() {
  const me = useApi<CurrentUser>('/me');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const setEmployerMode = async (on: boolean) => {
    setBusy(true);
    setError(null);
    try {
      await api('/me/preferences', { method: 'PATCH', body: { employerMode: on } });
      me.reload();
      // The header reads /me separately; reload so the menu updates at once.
      window.location.reload();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save the setting.');
    } finally {
      setBusy(false);
    }
  };

  const m = me.data;
  const inTeam = (m?.organizationCount ?? 0) > 0;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {m ? `Signed in as ${m.email ?? m.phone}` : 'Loading…'}
        </p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <Card
        title="Organization mode"
        description="Turn this on if you run a company, shop, restaurant, hotel or other organization. It adds the Organization area to your menu, where you set up your organization, list your places, post jobs and manage applicants."
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <button
              type="button"
              role="switch"
              id="employer-mode"
              aria-checked={m?.isEmployer ?? false}
              aria-labelledby="employer-mode-label"
              disabled={!m || busy || inTeam}
              onClick={() => void setEmployerMode(!m?.isEmployer)}
              className={cn(
                'relative h-6 w-11 shrink-0 rounded-full transition-colors disabled:opacity-60',
                m?.isEmployer ? 'bg-primary' : 'bg-border',
              )}
            >
              <span
                aria-hidden
                className={cn(
                  'absolute top-0.5 left-0.5 size-5 rounded-full bg-white shadow transition-transform',
                  m?.isEmployer && 'translate-x-5',
                )}
              />
            </button>
            <span id="employer-mode-label" className="text-sm font-medium">
              Organization mode
            </span>
          </div>
          {m?.isEmployer ? (
            <Link
              href="/employer"
              className={cn(buttonVariants({ variant: 'outline', size: 'sm' }))}
            >
              Open Organization area
            </Link>
          ) : null}
        </div>
        {inTeam ? (
          <p className="mt-3 text-xs text-muted-foreground">
            Always on while you are part of an organization&apos;s team.
          </p>
        ) : null}
      </Card>

      <div className="grid gap-4 sm:grid-cols-2">
        <Card title="Security" description="Password, two-factor sign-in and signed-in devices.">
          <Link
            href={'/account/security' as Route}
            className={cn(buttonVariants({ variant: 'outline' }), 'mt-2')}
          >
            Open security settings
          </Link>
        </Card>
        <Card title="Profile" description="What employers and people nearby see about you.">
          <Link href="/profile" className={cn(buttonVariants({ variant: 'outline' }), 'mt-2')}>
            Edit profile
          </Link>
        </Card>
      </div>
    </div>
  );
}
