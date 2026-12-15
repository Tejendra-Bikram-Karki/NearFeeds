'use client';

import { LABELS, ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { OrganizationForm } from '../../../../components/organization-form';
import { api } from '../../../../lib/api-client';
import type { BusinessListing, EmployerJob } from '../../../../lib/types';
import { useApi } from '../../../../lib/use-api';
import { AiSettingsCard } from './ai-settings-card';
import { useOrg } from './org-shell';

function Glance({ label, value, hint }: { label: string; value: number; hint: string }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value.toLocaleString('en-IN')}</p>
      <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}

/** What is happening in hiring and listings, with the next things to do. */
function AtAGlance() {
  const { org, can, readOnly } = useOrg();
  const jobs = useApi<EmployerJob[]>(can(O.JOBS_READ) ? `/orgs/${org.id}/jobs` : null);
  const listings = useApi<BusinessListing[]>(can(O.JOBS_READ) ? `/orgs/${org.id}/listings` : null);
  if (!can(O.JOBS_READ)) return null;
  const live = (jobs.data ?? []).filter((j) => j.displayStatus === 'published');
  const waiting = (jobs.data ?? []).filter((j) => j.displayStatus === 'pending_approval').length;
  const applicants = live.reduce((n, j) => n + (j.applicants ?? 0), 0);
  const fresh = (jobs.data ?? []).reduce((n, j) => n + (j.newApplicants ?? 0), 0);
  const liveListings = (listings.data ?? []).filter((l) => l.displayStatus === 'published').length;
  const base = `/employer/${org.id}`;
  return (
    <Card title="At a glance">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Glance
          label="Live jobs"
          value={live.length}
          hint={waiting ? `${waiting} waiting for review` : 'Shown in nearby search'}
        />
        <Glance label="New applicants" value={fresh} hint={`${applicants} in total on live jobs`} />
        <Glance label="Places, offers and trips" value={liveListings} hint="Live on Explore" />
        <Glance label="Locations" value={org.branchCount} hint={`${org.memberCount} in the team`} />
      </div>
      {!readOnly && can(O.JOBS_WRITE) ? (
        <div className="mt-4 flex flex-wrap gap-2">
          <Link href={`${base}/jobs/new` as Route} className={buttonVariants({ size: 'sm' })}>
            Post a job
          </Link>
          <Link
            href={`${base}/listings/new` as Route}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            Add a place, offer or trip
          </Link>
          <Link
            href={`${base}/candidates` as Route}
            className={buttonVariants({ size: 'sm', variant: 'outline' })}
          >
            Search people near you
          </Link>
        </div>
      ) : null}
    </Card>
  );
}

export function OrgOverview() {
  const { org, reload, can, readOnly } = useOrg();
  return (
    <div className="space-y-6">
      <AtAGlance />
      <p className="text-sm text-muted-foreground">
        Your roles here: {org.me.roles.map((r) => r.name).join(', ')}
      </p>
      {can(O.PROFILE_MANAGE) ? <AiSettingsCard /> : null}
      {can(O.PROFILE_MANAGE) ? (
        <Card title="Organization details">
          <OrganizationForm
            key={org.verification}
            initial={org}
            disabled={readOnly}
            submitLabel="Save details"
            onSubmit={async (values) => {
              await api(`/orgs/${org.id}`, { method: 'PATCH', body: values });
              reload();
            }}
          />
        </Card>
      ) : (
        <Card title="Organization details">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Type</dt>
              <dd>
                {LABELS.organizationType[org.type as keyof typeof LABELS.organizationType] ??
                  org.type}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Industry</dt>
              <dd>{org.industry ?? 'Not set'}</dd>
            </div>
          </dl>
          {org.description ? (
            <p className="mt-4 whitespace-pre-line text-sm">{org.description}</p>
          ) : null}
        </Card>
      )}
    </div>
  );
}
