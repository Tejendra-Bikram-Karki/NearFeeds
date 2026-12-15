'use client';

import { Alert, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { VerificationBadge } from '../../../components/verification-badge';
import type { MyOrganization } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';

export function EmployerHome() {
  const { data, error } = useApi<MyOrganization[]>('/me/organizations');
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Organization</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Set up your company or organization, its branches and team, then post jobs and list your
            places.
          </p>
        </div>
        <Link href="/employer/new" className={buttonVariants()}>
          Create an organization
        </Link>
      </div>
      {error ? <Alert tone="danger">{error.message}</Alert> : null}
      {data && data.length === 0 ? (
        <Card title="No organizations yet">
          <p className="text-sm text-muted-foreground">
            Create one for your company, shop, school or NGO. If a colleague already did, ask them
            to invite you by email.
          </p>
        </Card>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        {data?.map((org) => (
          <Card key={org.id}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <Link
                  href={`/employer/${org.id}`}
                  className="text-lg font-semibold hover:underline"
                >
                  {org.name}
                </Link>
                <p className="text-sm text-muted-foreground">
                  {org.roles.map((r) => r.name).join(', ')}
                </p>
              </div>
              <VerificationBadge status={org.verification} />
            </div>
            <nav aria-label={`${org.name} sections`} className="mt-4 flex flex-wrap gap-2">
              {[
                ['jobs', 'Jobs'],
                ['candidates', 'Find candidates'],
                ['branches', 'Branches'],
                ['team', 'Team and invites'],
                ['verification', 'Verification'],
              ].map(([path, label]) => (
                <Link
                  key={path}
                  href={`/employer/${org.id}/${path}` as Route}
                  className={buttonVariants({ variant: 'outline', size: 'sm' })}
                >
                  {label}
                </Link>
              ))}
            </nav>
            {org.status === 'suspended' ? (
              <p className="mt-3 text-sm text-danger">
                Suspended: read-only until NearFeeds reactivates it.
              </p>
            ) : null}
          </Card>
        ))}
      </div>
    </div>
  );
}
