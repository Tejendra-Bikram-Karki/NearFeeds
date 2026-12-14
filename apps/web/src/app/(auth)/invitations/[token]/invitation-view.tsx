'use client';

import { Alert, Button, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, type CurrentUser } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';

interface Preview {
  organization: { name: string; slug: string };
  role: { name: string };
  invitedBy: string;
  email: string;
  expiresAt: string;
}

export function InvitationView({ token }: { token: string }) {
  const router = useRouter();
  const invitation = useApi<Preview>(`/invitations/${encodeURIComponent(token)}`);
  const me = useApi<CurrentUser>('/me');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const here = `/invitations/${token}`;

  if (invitation.error) {
    return (
      <div className="space-y-4">
        <h1 className="text-xl font-semibold">Invitation not available</h1>
        <p className="text-sm text-muted-foreground">
          This link has expired, was revoked, or was already used. Ask the person who invited you to
          send a new one.
        </p>
      </div>
    );
  }
  if (!invitation.data) return <p className="text-sm text-muted-foreground">Loading...</p>;
  const inv = invitation.data;
  const signedIn = Boolean(me.data);
  const waitingForMe = !me.data && !me.error;

  const accept = async () => {
    setError(null);
    setPending(true);
    try {
      const res = await api<{ data: { organizationId: string } }>(
        `/invitations/${encodeURIComponent(token)}/accept`,
        { method: 'POST' },
      );
      router.push(`/employer/${res.data.organizationId}` as Route);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not accept the invitation.');
      setPending(false);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Join {inv.organization.name}</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          {inv.invitedBy} invited <span className="font-medium text-foreground">{inv.email}</span>{' '}
          to join as {inv.role.name}. The invitation expires on{' '}
          {new Date(inv.expiresAt).toLocaleDateString('en-GB')}.
        </p>
      </div>
      {error ? <Alert tone="danger">{error}</Alert> : null}
      {waitingForMe ? null : signedIn ? (
        <>
          {me.data?.email?.toLowerCase() !== inv.email.toLowerCase() ? (
            <Alert tone="warning">
              You are signed in as {me.data?.email ?? me.data?.phone}. Sign in with {inv.email} to
              accept.
            </Alert>
          ) : null}
          <Button className="w-full" disabled={pending} onClick={() => void accept()}>
            Accept invitation
          </Button>
        </>
      ) : (
        <div className="space-y-2">
          <Link
            href={`/login?next=${encodeURIComponent(here)}` as Route}
            className={buttonVariants({ className: 'w-full' })}
          >
            Log in to accept
          </Link>
          <Link
            href="/register"
            className={buttonVariants({ variant: 'outline', className: 'w-full' })}
          >
            Create an account with {inv.email}, then open this link again
          </Link>
        </div>
      )}
    </div>
  );
}
