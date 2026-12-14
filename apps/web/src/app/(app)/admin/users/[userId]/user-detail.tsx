'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { VerificationBadge } from '../../../../../components/verification-badge';
import { ApiError, api } from '../../../../../lib/api-client';
import { useApi } from '../../../../../lib/use-api';
import { useAdminOverview } from '../../admin-shell';
import { type AdminUser, USER_STATUS } from '../users-admin';

interface UserDetailData extends AdminUser {
  emailVerifiedAt: string | null;
  phoneVerifiedAt: string | null;
  activeSessions: number;
  recentLogins: { outcome: string; ip: string | null; occurredAt: string }[];
  profile: {
    id: string;
    headline: string | null;
    visibility: 'private' | 'employer_discoverable' | 'public';
    isPaused: boolean;
    hasResume: boolean;
    area: string | null;
    skills: number;
    experiences: number;
    updatedAt: string;
  } | null;
  organizations: {
    id: string;
    name: string;
    slug: string;
    verification: 'unverified' | 'pending' | 'verified' | 'rejected';
    roles: string[];
  }[];
  applications: number;
}

const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-GB') : 'Never');

/** One person: account, job seeker profile, organizations, recent sign-ins; disable or enable. */
export function UserDetail({ userId }: { userId: string }) {
  const user = useApi<UserDetailData>(`/admin/users/${userId}`);
  const overview = useAdminOverview();
  const [reason, setReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (user.error) return <Alert tone="danger">{user.error.message}</Alert>;
  if (!user.data) return <p className="text-sm text-muted-foreground">Loading...</p>;
  const u = user.data;
  const disabled = u.status === 'disabled';

  const change = async () => {
    setMessage(null);
    try {
      await api(
        `/admin/users/${u.id}/${disabled ? 'enable' : 'disable'}`,
        disabled ? { method: 'POST' } : { body: { reason } },
      );
      setMessage({
        tone: 'success',
        text: disabled
          ? `${u.fullName} can sign in again.`
          : `${u.fullName} is disabled and signed out.`,
      });
      setEditing(false);
      setReason('');
      user.reload();
      overview.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    }
  };

  return (
    <div className="space-y-5">
      <Link href="/admin/users" className="text-sm text-muted-foreground hover:underline">
        ← All users
      </Link>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <Card>
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{u.fullName}</h2>
            <p className="text-sm text-muted-foreground">
              {[u.email, u.phone].filter(Boolean).join(' · ')}
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Joined {when(u.createdAt)} · last sign-in {when(u.lastLoginAt)} · {u.activeSessions}{' '}
              active {u.activeSessions === 1 ? 'session' : 'sessions'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {u.platformRoles.map((r) => (
              <Badge key={r}>{r.replace(/_/g, ' ')}</Badge>
            ))}
            <Badge tone={USER_STATUS[u.status].tone}>{USER_STATUS[u.status].label}</Badge>
          </div>
        </div>
        {disabled && u.disabledReason ? (
          <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-danger">
            Disabled: {u.disabledReason}
          </p>
        ) : null}
        <div className="mt-4 border-t border-border pt-4">
          {editing && !disabled ? (
            <div className="space-y-3">
              <Field
                id="disable-reason"
                label="Why disable this account?"
                hint="They are signed out everywhere at once and cannot sign in."
              >
                <Input
                  id="disable-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <div className="flex gap-2">
                <Button disabled={reason.trim().length < 3} onClick={() => void change()}>
                  Disable account
                </Button>
                <Button variant="ghost" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="outline"
              size="sm"
              onClick={() => (disabled ? void change() : setEditing(true))}
            >
              {disabled ? 'Enable account' : 'Disable account'}
            </Button>
          )}
        </div>
      </Card>

      <div className="grid gap-5 md:grid-cols-2">
        <Card title="Job seeker profile">
          {u.profile?.headline ? (
            <div className="space-y-2 text-sm">
              <p className="font-medium">{u.profile.headline}</p>
              <p className="text-muted-foreground">
                {LABELS.visibility[u.profile.visibility]}
                {u.profile.isPaused ? ' (paused)' : ''}
                {u.profile.area ? ` · ${u.profile.area}` : ''}
              </p>
              <p className="text-muted-foreground">
                {u.profile.skills} skills · {u.profile.experiences} jobs in work history ·{' '}
                {u.profile.hasResume ? 'resume uploaded' : 'no resume'}
              </p>
              <p className="text-muted-foreground">{u.applications} applications sent</p>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No job seeker profile yet.</p>
          )}
        </Card>
        <Card title="Organizations">
          {u.organizations.length ? (
            <ul className="space-y-2 text-sm">
              {u.organizations.map((o) => (
                <li key={o.id} className="flex flex-wrap items-center gap-2">
                  <Link
                    href={`/companies/${o.slug}` as Route}
                    className="font-medium hover:underline"
                  >
                    {o.name}
                  </Link>
                  <VerificationBadge status={o.verification} />
                  <span className="text-muted-foreground">{o.roles.join(', ')}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Not a member of any organization.</p>
          )}
        </Card>
      </div>

      <Card title="Recent sign-ins">
        {u.recentLogins.length ? (
          <ul className="space-y-1 text-sm">
            {u.recentLogins.slice(0, 10).map((l) => (
              <li key={l.occurredAt} className="flex justify-between gap-3">
                <span>{l.outcome.replace(/_/g, ' ')}</span>
                <span className="text-muted-foreground">
                  {when(l.occurredAt)}
                  {l.ip ? ` · ${l.ip}` : ''}
                </span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No sign-ins yet.</p>
        )}
      </Card>
    </div>
  );
}
