'use client';

import { isBusinessKind, ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams, usePathname } from 'next/navigation';
import { createContext, useContext, type ReactNode } from 'react';
import { VerificationBadge } from '../../../../components/verification-badge';
import type { Organization, Sector } from '../../../../lib/types';
import { usePlatformConfig } from '../../../../lib/platform';
import { useApi } from '../../../../lib/use-api';

interface OrgContextValue {
  org: Organization;
  reload: () => void;
  can: (permission: string) => boolean;
  readOnly: boolean;
}

const OrgContext = createContext<OrgContextValue | null>(null);

export function useOrg(): OrgContextValue {
  const value = useContext(OrgContext);
  if (!value) throw new Error('useOrg is used outside OrgShell');
  return value;
}

export function OrgShell({ children }: { children: ReactNode }) {
  const { orgId } = useParams<{ orgId: string }>();
  const pathname = usePathname();
  const { data: org, error, reload } = useApi<Organization>(`/orgs/${orgId}`);
  const sectors = useApi<Sector[]>('/sectors');
  const platform = usePlatformConfig();
  const businessOpen = sectors.data?.some((s) => isBusinessKind(s.kind)) ?? false;
  const earnOpen = sectors.data?.some((s) => s.slug === 'earn') ?? false;

  if (error) {
    return (
      <Alert tone="danger">
        {error.status === 404
          ? 'This organization does not exist or you are not a member.'
          : error.message}
      </Alert>
    );
  }
  if (!org) return <p className="text-sm text-muted-foreground">Loading...</p>;

  const can = (p: string) => org.me.permissions.includes(p);
  const base = `/employer/${org.id}`;
  const tabs = [
    { href: base, label: 'Overview', show: true },
    { href: `${base}/jobs`, label: 'Jobs', show: can(O.JOBS_READ) },
    {
      href: `${base}/listings`,
      label: 'Listings',
      show: can(O.JOBS_READ) && (businessOpen || pathname.startsWith(`${base}/listings`)),
    },
    {
      href: `${base}/applicants`,
      label: 'Applicants',
      show: can(O.APPLICATIONS_READ) || can(O.INTERVIEWS_FEEDBACK_WRITE),
    },
    {
      href: `${base}/ads`,
      label: 'Sponsored reels',
      show: can(O.PROFILE_READ) && (earnOpen || pathname.startsWith(`${base}/ads`)),
    },
    { href: `${base}/candidates`, label: 'Find candidates', show: can(O.CANDIDATES_SEARCH) },
    { href: `${base}/branches`, label: 'Branches', show: can(O.BRANCHES_READ) },
    { href: `${base}/team`, label: 'Team', show: can(O.MEMBERS_MANAGE) },
    { href: `${base}/verification`, label: 'Verification', show: can(O.PROFILE_MANAGE) },
    {
      href: `${base}/billing`,
      label: 'Billing and wallet',
      // Hidden while NearFeeds is free (payments off in Admin > Settings).
      show: can(O.BILLING_READ) && platform.payments,
    },
  ].filter((t) => t.show);
  const isActive = (href: string) =>
    href === base ? pathname === base : pathname === href || pathname.startsWith(`${href}/`);

  return (
    <OrgContext.Provider value={{ org, reload, can, readOnly: org.status !== 'active' }}>
      <div className="space-y-6">
        <div>
          <Link href="/employer" className="text-sm text-muted-foreground hover:underline">
            Organization
          </Link>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight">{org.name}</h1>
            <VerificationBadge status={org.verification} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Public page:{' '}
            <Link href={`/companies/${org.slug}` as Route} className="underline">
              /companies/{org.slug}
            </Link>
          </p>
        </div>
        {org.status === 'suspended' ? (
          <Alert tone="danger">
            This organization is suspended{org.statusReason ? `: ${org.statusReason}` : ''}. You can
            view it but not make changes.
          </Alert>
        ) : null}
        <nav
          aria-label="Organization"
          className="flex gap-1 overflow-x-auto border-b border-border"
        >
          {tabs.map((t) => (
            <Link
              key={t.href}
              href={t.href as Route}
              aria-current={isActive(t.href) ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-3 py-2 text-sm font-medium whitespace-nowrap',
                isActive(t.href)
                  ? 'border-primary text-foreground'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
        {children}
      </div>
    </OrgContext.Provider>
  );
}
