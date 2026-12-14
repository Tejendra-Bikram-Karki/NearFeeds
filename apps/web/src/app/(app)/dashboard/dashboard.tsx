'use client';

import { LABELS } from '@nearfeeds/constants';
import { Badge, Card, Progress, buttonVariants } from '@nearfeeds/ui';
import Link from 'next/link';
import type { CurrentUser } from '../../../lib/api-client';
import { useApi } from '../../../lib/use-api';
import { MISSING_LABEL, type CandidateProfile, type MyOrganization } from '../../../lib/types';
import { VerificationBadge } from '../../../components/verification-badge';

export function Dashboard() {
  const me = useApi<CurrentUser>('/me');
  const profile = useApi<CandidateProfile>('/candidates/me');
  const orgs = useApi<MyOrganization[]>('/me/organizations');

  const firstName = me.data?.fullName.split(' ')[0];
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">
          {firstName ? `Namaste, ${firstName}` : 'Welcome'}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Build your profile to be found for jobs nearby, or set up your organization to hire.
        </p>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card
          title="Your job seeker profile"
          description={
            profile.data
              ? `${LABELS.visibility[profile.data.visibility]}${profile.data.isPaused ? ' (paused)' : ''}`
              : 'Loading...'
          }
        >
          {profile.data ? (
            <>
              <div className="flex items-center gap-3">
                <Progress value={profile.data.completeness.percent} label="Profile completeness" />
                <span className="text-sm font-medium">{profile.data.completeness.percent}%</span>
              </div>
              {profile.data.completeness.missing.length ? (
                <ul className="mt-4 space-y-1 text-sm text-muted-foreground">
                  {profile.data.completeness.missing.slice(0, 3).map((item) => (
                    <li key={item}>• {MISSING_LABEL[item] ?? item}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-success">Your profile is complete.</p>
              )}
              <Link href="/profile" className={`${buttonVariants()} mt-4`}>
                {profile.data.completeness.percent ? 'Edit profile' : 'Build your profile'}
              </Link>
            </>
          ) : null}
        </Card>

        <Card title="Hiring" description="Organizations you belong to">
          {orgs.data?.length ? (
            <ul className="divide-y divide-border">
              {orgs.data.map((org) => (
                <li
                  key={org.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5"
                >
                  <div>
                    <Link href={`/employer/${org.id}`} className="font-medium hover:underline">
                      {org.name}
                    </Link>
                    <p className="text-xs text-muted-foreground">
                      {org.roles.map((r) => r.name).join(', ')}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {org.status === 'suspended' ? <Badge tone="danger">Suspended</Badge> : null}
                    <VerificationBadge status={org.verification} />
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">
              {orgs.data ? 'You are not part of an organization yet.' : 'Loading...'}
            </p>
          )}
          <Link href="/employer/new" className={`${buttonVariants({ variant: 'outline' })} mt-4`}>
            Create an organization
          </Link>
        </Card>
      </div>

      {me.data && !me.data.mfa.enabled ? (
        <Card
          title="Protect your account"
          description="Turn on two-factor sign-in so a stolen password is not enough."
        >
          <Link href="/account/security" className={buttonVariants({ variant: 'outline' })}>
            Account security
          </Link>
        </Card>
      ) : null}
    </div>
  );
}
