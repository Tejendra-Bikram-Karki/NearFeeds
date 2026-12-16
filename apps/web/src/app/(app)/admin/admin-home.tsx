'use client';

import { Card, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useAdminOverview } from './admin-shell';

function Stat({
  label,
  value,
  hint,
  href,
  attention,
}: {
  label: string;
  value: number;
  hint?: string;
  href?: Route;
  attention?: boolean;
}) {
  const body = (
    <div
      className={cn(
        'h-full rounded-xl border bg-surface p-5 transition-colors',
        attention && value > 0 ? 'border-primary/40 bg-primary/5' : 'border-border',
        href ? 'hover:border-primary' : '',
      )}
    >
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          'mt-2 text-3xl font-semibold tracking-tight',
          attention && value > 0 ? 'text-primary' : '',
        )}
      >
        {value.toLocaleString('en-IN')}
      </p>
      {hint ? <p className="mt-1 text-xs text-muted-foreground">{hint}</p> : null}
    </div>
  );
  return href ? (
    <Link href={href} className="block h-full">
      {body}
    </Link>
  ) : (
    body
  );
}

/** Admin home: what needs attention first, then how the marketplace is doing. */
export function AdminHome() {
  const { data: o } = useAdminOverview();
  const waiting =
    (o.jobs?.pending ?? 0) +
    (o.verification?.pending ?? 0) +
    (o.posts?.reported ?? 0) +
    (o.posts?.walkers ?? 0) +
    (o.posts?.reels ?? 0) +
    (o.posts?.ads ?? 0) +
    (o.listings?.pending ?? 0) +
    (o.reports?.open ?? 0) +
    (o.billing?.awaitingVerification ?? 0);

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Needs your attention</h2>
        {waiting === 0 ? (
          <Card>
            <p className="text-sm text-muted-foreground">
              Nothing is waiting. New jobs, verification requests and reported posts show up here.
            </p>
          </Card>
        ) : null}
        <div className="grid gap-4 sm:grid-cols-2">
          {o.jobs ? (
            <Stat
              label="Jobs waiting for approval"
              value={o.jobs.pending}
              hint="From employers without the Business Verified badge"
              href="/admin/jobs"
              attention
            />
          ) : null}
          {o.listings?.pending ? (
            <Stat
              label="Listings waiting for approval"
              value={o.listings.pending}
              hint="Places, offers and tours from businesses"
              href={'/admin/listings' as Route}
              attention
            />
          ) : null}
          {o.reports?.open ? (
            <Stat
              label="Open reports"
              value={o.reports.open}
              hint="Jobs, listings, organizations and people members reported"
              href={'/admin/reports' as Route}
              attention
            />
          ) : null}
          {o.billing?.awaitingVerification ? (
            <Stat
              label="Bank payments to check"
              value={o.billing.awaitingVerification}
              hint="Confirm the money arrived, then approve"
              href={'/admin/billing?tab=orders' as Route}
              attention
            />
          ) : null}
          {o.verification ? (
            <Stat
              label="Verification requests"
              value={o.verification.pending}
              hint="Employers asking for the Business Verified badge"
              href="/admin/verification"
              attention
            />
          ) : null}
          {o.posts ? (
            <Stat
              label="Reported feed posts"
              value={o.posts.reported}
              hint="Posts members flagged as spam, scams or abuse"
              href={'/admin/posts' as Route}
              attention
            />
          ) : null}
          {o.posts?.ads ? (
            <Stat
              label="Sponsored reels to review"
              value={o.posts.ads}
              hint="Organizations waiting to run an Earn ad"
              href={'/admin/earn' as Route}
              attention
            />
          ) : null}
          {o.posts?.reels ? (
            <Stat
              label="Reported reels"
              value={o.posts.reels}
              hint="Short videos members flagged"
              href={'/admin/earn' as Route}
              attention
            />
          ) : null}
          {o.posts?.walkers ? (
            <Stat
              label="Walk Together reports"
              value={o.posts.walkers}
              hint="Safety reports about walkers"
              href={'/admin/walk' as Route}
              attention
            />
          ) : null}
        </div>
      </section>

      {o.sectors ? (
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Quick actions</h2>
          <div className="flex flex-wrap gap-2">
            {(
              [
                ['/admin/import', 'Import nearby businesses'],
                ['/admin/sectors', 'Open or close sectors'],
                ['/admin/organizations', 'Verify organizations'],
                ['/admin/users', 'Find a user'],
              ] as const
            ).map(([href, label]) => (
              <Link
                key={href}
                href={href as Route}
                className="rounded-full border border-border bg-surface px-4 py-2 text-sm font-medium transition hover:border-primary hover:text-primary"
              >
                {label}
              </Link>
            ))}
            <span className="self-center text-xs text-muted-foreground">
              {o.sectors.active} of {o.sectors.total} sectors open
              {o.listings
                ? ` · ${o.listings.live.toLocaleString('en-IN')} live places, offers and trips`
                : ''}
            </span>
          </div>
        </section>
      ) : null}

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Marketplace</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {o.jobs ? (
            <Stat
              label="Live jobs"
              value={o.jobs.live}
              hint={`${o.jobs.declined} declined`}
              href={'/admin/jobs?status=published' as Route}
            />
          ) : null}
          {o.applications ? (
            <Stat
              label="Applications"
              value={o.applications.total}
              hint={`${o.applications.thisWeek} in the last 7 days`}
            />
          ) : null}
          {o.organizations ? (
            <Stat
              label="Organizations"
              value={o.organizations.total}
              hint={`${o.organizations.verified} verified · ${o.organizations.suspended} suspended`}
              href="/admin/organizations"
            />
          ) : null}
          {o.users ? (
            <Stat
              label="Users"
              value={o.users.total}
              hint={`${o.users.newThisWeek} new this week · ${o.users.profiles} job seeker profiles`}
              href="/admin/users"
            />
          ) : null}
        </div>
      </section>
      <p className="text-xs text-muted-foreground">
        Your roles: {o.roles.map((r) => r.replace(/_/g, ' ')).join(', ')}. Every decision you make
        here is recorded in the audit log.
      </p>
    </div>
  );
}
