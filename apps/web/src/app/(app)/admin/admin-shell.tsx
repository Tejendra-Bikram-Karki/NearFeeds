'use client';

import { ERROR_CODES } from '@nearfeeds/constants';
import { Card, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, createContext, useContext } from 'react';
import { useApi } from '../../../lib/use-api';

export interface AdminOverview {
  roles: string[];
  jobs: { pending: number; live: number; declined: number } | null;
  verification: { pending: number } | null;
  organizations: { total: number; verified: number; suspended: number } | null;
  users: { total: number; newThisWeek: number; disabled: number; profiles: number } | null;
  applications: { total: number; thisWeek: number } | null;
  posts: { reported: number; walkers?: number; reels?: number; ads?: number } | null;
  sectors: { active: number; total: number } | null;
  listings: { pending: number; live: number } | null;
}

const OverviewContext = createContext<{ data: AdminOverview; reload: () => void } | null>(null);

/** The overview counts, loaded once by the admin shell. */
export function useAdminOverview() {
  const value = useContext(OverviewContext);
  if (!value) throw new Error('useAdminOverview must be used inside AdminShell');
  return value;
}

/** Shell for every admin page: checks access, then shows the section tabs. */
export function AdminShell({ children }: { children: ReactNode }) {
  const overview = useApi<AdminOverview>('/admin/overview');
  const pathname = usePathname();

  if (overview.error) return <AccessProblem code={overview.error.code} />;
  if (!overview.data) return <p className="text-sm text-muted-foreground">Loading...</p>;

  const o = overview.data;
  const tabs: { href: Route; label: string; count?: number | undefined; show: boolean }[] = [
    { href: '/admin', label: 'Overview', show: true },
    { href: '/admin/jobs', label: 'Job reviews', count: o.jobs?.pending, show: Boolean(o.jobs) },
    {
      href: '/admin/listings' as Route,
      label: 'Listing reviews',
      count: o.listings?.pending,
      show: Boolean(o.listings),
    },
    {
      href: '/admin/verification',
      label: 'Verification',
      count: o.verification?.pending,
      show: Boolean(o.verification),
    },
    {
      href: '/admin/posts' as Route,
      label: 'Reported posts',
      count: o.posts?.reported,
      show: Boolean(o.posts),
    },
    {
      href: '/admin/walk' as Route,
      label: 'Walk Together reports',
      count: o.posts?.walkers,
      show: Boolean(o.posts),
    },
    {
      href: '/admin/earn' as Route,
      label: 'Earn ads and reports',
      count: (o.posts?.reels ?? 0) + (o.posts?.ads ?? 0) || undefined,
      show: Boolean(o.posts),
    },
    { href: '/admin/organizations', label: 'Organizations', show: Boolean(o.organizations) },
    { href: '/admin/users', label: 'Users and profiles', show: Boolean(o.users) },
    { href: '/admin/sectors' as Route, label: 'Sectors', show: Boolean(o.sectors) },
    { href: '/admin/import' as Route, label: 'Import places', show: Boolean(o.sectors) },
  ];

  return (
    <OverviewContext.Provider value={{ data: o, reload: overview.reload }}>
      <div className="space-y-6">
        <div>
          <p className="text-sm font-medium text-primary">NearFeeds administration</p>
          <h1 className="mt-1 text-2xl font-semibold tracking-tight">Admin</h1>
        </div>
        <nav aria-label="Admin sections" className="overflow-x-auto border-b border-border">
          <ul className="flex gap-1">
            {tabs
              .filter((t) => t.show)
              .map((t) => {
                const active =
                  t.href === '/admin' ? pathname === '/admin' : pathname.startsWith(t.href);
                return (
                  <li key={t.href}>
                    <Link
                      href={t.href}
                      aria-current={active ? 'page' : undefined}
                      className={cn(
                        'inline-flex items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap',
                        active
                          ? 'border-primary text-primary'
                          : 'border-transparent text-muted-foreground hover:text-foreground',
                      )}
                    >
                      {t.label}
                      {t.count ? (
                        <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                          {t.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                );
              })}
          </ul>
        </nav>
        {children}
      </div>
    </OverviewContext.Provider>
  );
}

function AccessProblem({ code }: { code: string }) {
  if (code === ERROR_CODES.MFA_SETUP_REQUIRED) {
    return (
      <Card title="Turn on two-factor sign-in to use admin tools">
        <p className="text-sm text-muted-foreground">
          Admin accounts must use an authenticator app. It takes a minute.
        </p>
        <Link href="/account/security" className={`${buttonVariants()} mt-4`}>
          Open account security
        </Link>
      </Card>
    );
  }
  if (code === ERROR_CODES.MFA_REQUIRED) {
    return (
      <Card title="Log in again with your authenticator code">
        <p className="text-sm text-muted-foreground">
          Admin tools need a sign-in that used your authenticator code.
        </p>
        <Link href="/login?next=/admin" className={`${buttonVariants()} mt-4`}>
          Log in again
        </Link>
      </Card>
    );
  }
  return (
    <Card title="You don't have admin access">
      <div className="space-y-3 text-sm text-muted-foreground">
        <p>Admin tools are for the NearFeeds team. Ask a Super Admin to give you a role.</p>
        <p>
          Running NearFeeds on your own computer? Make your account Super Admin with{' '}
          <code className="rounded bg-muted px-1.5 py-0.5 text-foreground">
            pnpm admin:grant your@email.com
          </code>
          , turn on two-factor sign-in, then log in again.
        </p>
      </div>
    </Card>
  );
}
