'use client';

import { ERROR_CODES, PLATFORM_PERMISSIONS as P, PLATFORM_ROLES } from '@nearfeeds/constants';
import { Button, Card, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { type ReactNode, createContext, useContext } from 'react';
import { isOffline } from '../../../lib/api-client';
import { useApi } from '../../../lib/use-api';
import { AdminIcon, type AdminIconName } from './admin-icons';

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
  events?: { pending: number; live: number } | null;
  permissions: string[];
  reports: { open: number } | null;
  billing: { awaitingVerification: number; paidThisWeek: number } | null;
  trend: {
    days: string[];
    users: number[];
    jobs: number[];
    applications: number[];
    posts: number[];
  } | null;
  community: { postsThisWeek: number; walkers: number; reels: number; liveAds: number } | null;
}

const OverviewContext = createContext<{ data: AdminOverview; reload: () => void } | null>(null);

/** The overview counts, loaded once by the admin shell. */
export function useAdminOverview() {
  const value = useContext(OverviewContext);
  if (!value) throw new Error('useAdminOverview must be used inside AdminShell');
  return value;
}

/** Whether the signed-in staff member holds a platform permission. */
export function useCan() {
  const { data } = useAdminOverview();
  return (permission: string) => data.permissions.includes(permission);
}

/** Shell for every admin page: checks access, then shows the sections beside the page. */
export function AdminShell({ children }: { children: ReactNode }) {
  const overview = useApi<AdminOverview>('/admin/overview');
  const pathname = usePathname();

  if (overview.error && !overview.data) {
    return <AccessProblem code={overview.error.code} onRetry={overview.reload} />;
  }
  if (!overview.data) return <AdminSkeleton />;

  const o = overview.data;
  const has = (p: string) => o.permissions.includes(p);
  type Tab = {
    href: Route;
    label: string;
    icon: AdminIconName;
    count?: number | undefined;
    show: boolean;
  };
  const groups: { label: string; tabs: Tab[] }[] = [
    {
      label: 'Content',
      tabs: [
        {
          href: '/admin/jobs',
          label: 'Jobs',
          icon: 'briefcase',
          count: o.jobs?.pending,
          show: Boolean(o.jobs),
        },
        {
          href: '/admin/listings' as Route,
          label: 'Business listings',
          icon: 'store',
          count: o.listings?.pending,
          show: Boolean(o.listings),
        },
        {
          href: '/admin/events' as Route,
          label: 'Events',
          icon: 'calendar',
          count: o.events?.pending,
          show: Boolean(o.events),
        },
        {
          href: '/admin/reports' as Route,
          label: 'Reports centre',
          icon: 'flag',
          count: o.reports?.open,
          show: Boolean(o.reports),
        },
        {
          href: '/admin/posts' as Route,
          label: 'Feed posts',
          icon: 'message',
          count: o.posts?.reported,
          show: Boolean(o.posts),
        },
        {
          href: '/admin/walk' as Route,
          label: 'Walk Together',
          icon: 'walk',
          count: o.posts?.walkers,
          show: Boolean(o.posts),
        },
        {
          href: '/admin/manage' as Route,
          label: 'Bulk manager',
          icon: 'check',
          show: o.roles.includes(PLATFORM_ROLES.SUPER_ADMIN),
        },
        {
          href: '/admin/earn' as Route,
          label: 'Ads and reels',
          icon: 'play',
          count: (o.posts?.reels ?? 0) + (o.posts?.ads ?? 0) || undefined,
          show: Boolean(o.posts) || has(P.ADS_MANAGE),
        },
      ],
    },
    {
      label: 'People',
      tabs: [
        {
          href: '/admin/verification',
          label: 'Verification',
          icon: 'badge',
          count: o.verification?.pending,
          show: Boolean(o.verification),
        },
        {
          href: '/admin/organizations',
          label: 'Organizations',
          icon: 'building',
          show: Boolean(o.organizations),
        },
        {
          href: '/admin/users',
          label: 'Users and profiles',
          icon: 'users',
          show: Boolean(o.users),
        },
        {
          href: '/admin/staff' as Route,
          label: 'Staff and roles',
          icon: 'shield',
          show: has(P.USERS_READ),
        },
      ],
    },
    {
      label: 'Money',
      tabs: [
        {
          href: '/admin/billing' as Route,
          label: 'Billing and payments',
          icon: 'wallet',
          count: o.billing?.awaitingVerification,
          show: Boolean(o.billing),
        },
      ],
    },
    {
      label: 'Platform',
      tabs: [
        {
          href: '/admin/settings' as Route,
          label: 'Settings and switches',
          icon: 'settings',
          show: has(P.SETTINGS_MANAGE),
        },
        {
          href: '/admin/sectors' as Route,
          label: 'Sectors and fields',
          icon: 'layers',
          show: Boolean(o.sectors),
        },
        {
          href: '/admin/job-import' as Route,
          label: 'Job import',
          icon: 'download',
          show: has(P.SETTINGS_MANAGE),
        },
        {
          href: '/admin/import' as Route,
          label: 'Import places',
          icon: 'download',
          show: Boolean(o.sectors),
        },
        {
          href: '/admin/pages' as Route,
          label: 'Pages',
          icon: 'file',
          show: has(P.CONTENT_MANAGE),
        },
        {
          href: '/admin/audit' as Route,
          label: 'Audit log',
          icon: 'list',
          show: has(P.AUDIT_READ),
        },
      ],
    },
  ];

  const all: Tab[] = [
    { href: '/admin', label: 'Overview', icon: 'home', show: true },
    ...groups.flatMap((g) => g.tabs),
  ];
  const current = all
    .filter((t) => (t.href === '/admin' ? pathname === '/admin' : pathname.startsWith(t.href)))
    .at(-1);

  const link = (t: Tab) => {
    const active = t === current;
    return (
      <li key={t.href}>
        <Link
          href={t.href}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'group relative flex items-center gap-3 rounded-xl px-3 py-2 text-sm font-medium whitespace-nowrap transition-all duration-200',
            active
              ? 'bg-gradient-to-r from-primary to-[#8b5cf6] text-white shadow-lg shadow-primary/40'
              : 'text-white/65 hover:translate-x-0.5 hover:bg-white/8 hover:text-white',
          )}
        >
          <AdminIcon
            name={t.icon}
            className={cn(
              'size-[18px] shrink-0',
              active ? '' : 'text-white/50 group-hover:text-violet-200',
            )}
          />
          <span className="flex-1">{t.label}</span>
          {t.count ? (
            <span
              className={cn(
                'min-w-5 rounded-full px-1.5 py-0.5 text-center text-xs font-semibold',
                active
                  ? 'bg-white/25 text-white'
                  : 'bg-accent text-white shadow-sm shadow-accent/40',
              )}
            >
              {t.count}
            </span>
          ) : null}
        </Link>
      </li>
    );
  };

  return (
    <OverviewContext.Provider value={{ data: o, reload: overview.reload }}>
      {/* Admin pages use more of the screen than the member pages around them. */}
      <div className="relative left-1/2 w-[min(100vw-2rem,84rem)] -translate-x-1/2">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
          <nav aria-label="Admin sections" className="min-w-0 lg:sticky lg:top-20 lg:self-start">
            <div className="nf-hero relative overflow-hidden rounded-3xl p-3 shadow-xl shadow-primary/15">
              <div
                aria-hidden
                className="nf-hero-grid pointer-events-none absolute inset-0 opacity-50"
              />
              <div className="nf-glass relative mb-2 hidden items-center gap-3 rounded-2xl p-3 lg:flex">
                <span className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-accent shadow-md shadow-primary/40">
                  <AdminIcon name="shield" className="size-5" />
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-semibold">Admin console</p>
                  <p className="truncate text-xs text-white/60 capitalize">
                    {o.roles.map((r) => r.replace(/_/g, ' ')).join(', ')}
                  </p>
                </div>
              </div>
              <ul className="relative flex gap-1 overflow-x-auto pb-1 lg:block lg:space-y-0.5 lg:overflow-visible lg:pb-0">
                {link(all[0]!)}
                {groups.map((g) => {
                  const shown = g.tabs.filter((t) => t.show);
                  if (!shown.length) return null;
                  return (
                    <li key={g.label} className="contents lg:block">
                      <p className="hidden px-3 pt-4 pb-1 text-[10px] font-semibold tracking-[0.2em] text-violet-200/60 uppercase lg:block">
                        {g.label}
                      </p>
                      <ul className="contents lg:block lg:space-y-0.5">{shown.map(link)}</ul>
                    </li>
                  );
                })}
              </ul>
            </div>
          </nav>
          <div className="min-w-0 space-y-6">
            {current && current.href !== '/admin' ? (
              <div className="flex items-center gap-3">
                <span className="flex size-11 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-[#8b5cf6] text-white shadow-lg shadow-primary/30">
                  <AdminIcon name={current.icon} />
                </span>
                <div>
                  <p className="text-xs font-medium text-muted-foreground">
                    <Link href="/admin" className="hover:text-primary">
                      Admin
                    </Link>{' '}
                    / {groups.find((g) => g.tabs.includes(current))?.label}
                  </p>
                  <h1 className="text-2xl font-bold tracking-tight">{current.label}</h1>
                </div>
              </div>
            ) : null}
            {children}
          </div>
        </div>
      </div>
    </OverviewContext.Provider>
  );
}

function AdminSkeleton() {
  return (
    <div className="relative left-1/2 w-[min(100vw-2rem,84rem)] -translate-x-1/2" aria-busy>
      <p className="sr-only">Loading the admin console…</p>
      <div className="grid gap-6 lg:grid-cols-[15rem_minmax(0,1fr)]">
        <div className="hidden h-[32rem] animate-pulse rounded-2xl bg-muted lg:block" />
        <div className="space-y-4">
          <div className="h-36 animate-pulse rounded-2xl bg-muted" />
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-32 animate-pulse rounded-2xl bg-muted" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

function AccessProblem({ code, onRetry }: { code: string; onRetry: () => void }) {
  if (code === 'NETWORK_ERROR') {
    return (
      <Card title={isOffline() ? 'No internet connection' : 'Could not reach NearFeeds'}>
        <p className="text-sm text-muted-foreground">
          {isOffline()
            ? 'Check your Wi-Fi or mobile data, then try again. Nothing you did was lost.'
            : 'The server did not answer. It may be restarting. Try again in a moment.'}
        </p>
        <Button className="mt-4" onClick={onRetry}>
          Try again
        </Button>
      </Card>
    );
  }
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
