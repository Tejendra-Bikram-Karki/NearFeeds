'use client';

import { PLATFORM_PERMISSIONS as P } from '@nearfeeds/constants';
import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type CurrentUser } from '../../../lib/api-client';
import { usePlatformConfig } from '../../../lib/platform';
import { useApi } from '../../../lib/use-api';
import { AdminIcon, type AdminIconName } from './admin-icons';
import { type AdminOverview, useAdminOverview } from './admin-shell';

const n = (v: number) => v.toLocaleString('en-IN');

type Trend = NonNullable<AdminOverview['trend']>;
type Metric = 'users' | 'jobs' | 'applications' | 'posts';

const METRICS: { key: Metric; label: string; noun: string }[] = [
  { key: 'users', label: 'Sign-ups', noun: 'new members' },
  { key: 'jobs', label: 'Jobs posted', noun: 'jobs posted' },
  { key: 'applications', label: 'Applications', noun: 'applications' },
  { key: 'posts', label: 'Feed posts', noun: 'feed posts' },
];

const shortDay = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  });

function greeting() {
  const h = new Date().getHours();
  return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
}

/** Admin home: a greeting with platform health, what needs attention, then how NearFeeds is doing. */
export function AdminHome() {
  const { data: o } = useAdminOverview();
  const me = useApi<CurrentUser>('/me');
  const health = useHealth();
  const platform = usePlatformConfig();

  const queue: {
    label: string;
    hint: string;
    count: number;
    href: Route;
    icon: AdminIconName;
  }[] = [
    {
      label: 'Jobs waiting for approval',
      hint: 'From employers without the Business Verified badge',
      count: o.jobs?.pending ?? 0,
      href: '/admin/jobs',
      icon: 'briefcase',
    },
    {
      label: 'Listings waiting for approval',
      hint: 'Places, offers and tours from businesses',
      count: o.listings?.pending ?? 0,
      href: '/admin/listings' as Route,
      icon: 'store',
    },
    {
      label: 'Open reports',
      hint: 'Jobs, listings, organizations and people members reported',
      count: o.reports?.open ?? 0,
      href: '/admin/reports' as Route,
      icon: 'flag',
    },
    {
      label: 'Verification requests',
      hint: 'Employers asking for the Business Verified badge',
      count: o.verification?.pending ?? 0,
      href: '/admin/verification',
      icon: 'badge',
    },
    {
      label: 'Bank payments to check',
      hint: 'Confirm the money arrived, then approve',
      count: o.billing?.awaitingVerification ?? 0,
      href: '/admin/billing?tab=orders' as Route,
      icon: 'wallet',
    },
    {
      label: 'Reported feed posts',
      hint: 'Posts members flagged as spam, scams or abuse',
      count: o.posts?.reported ?? 0,
      href: '/admin/posts' as Route,
      icon: 'message',
    },
    {
      label: 'Sponsored reels to review',
      hint: 'Organizations waiting to run an Earn ad',
      count: o.posts?.ads ?? 0,
      href: '/admin/earn' as Route,
      icon: 'play',
    },
    {
      label: 'Reported reels',
      hint: 'Short videos members flagged',
      count: o.posts?.reels ?? 0,
      href: '/admin/earn' as Route,
      icon: 'play',
    },
    {
      label: 'Walk Together reports',
      hint: 'Safety reports about walkers',
      count: o.posts?.walkers ?? 0,
      href: '/admin/walk' as Route,
      icon: 'walk',
    },
  ];
  const waiting = queue.filter((q) => q.count > 0);
  const total = waiting.reduce((sum, q) => sum + q.count, 0);
  const firstName = me.data?.fullName.split(' ')[0];

  return (
    <div className="space-y-6">
      {/* Hero */}
      <section className="nf-hero relative overflow-hidden rounded-3xl p-6 shadow-xl shadow-primary/15 sm:p-8">
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <div
          aria-hidden
          className="pointer-events-none absolute -top-16 -right-10 size-64 rounded-full bg-white/10 blur-2xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-20 left-1/3 size-56 rounded-full bg-accent/30 blur-3xl"
        />
        <div className="relative flex flex-wrap items-end justify-between gap-6">
          <div className="space-y-2">
            <p className="text-sm font-medium text-white/80">
              {new Date().toLocaleDateString('en-GB', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
              })}
            </p>
            <h1 className="text-2xl font-bold tracking-tight sm:text-4xl">
              {greeting()}
              {firstName ? (
                <>
                  , <span className="nf-gradient-text">{firstName}</span>
                </>
              ) : null}
            </h1>
            <p className="max-w-xl text-sm text-white/85">
              {total
                ? `${n(total)} ${total === 1 ? 'item needs' : 'items need'} a decision. Start with the oldest; every decision is recorded in the audit log.`
                : 'All caught up. New jobs, reports and verification requests will show up here.'}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <HealthPill health={health} />
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur">
              <AdminIcon name="layers" className="size-4" />
              {o.sectors ? `${o.sectors.active} of ${o.sectors.total} sectors open` : 'Sectors'}
            </span>
          </div>
        </div>
      </section>

      {/* KPIs */}
      <section aria-label="Key numbers" className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {o.users ? (
          <Kpi
            icon="users"
            tone="violet"
            label="Members"
            value={o.users.total}
            delta={`+${n(o.users.newThisWeek)} this week`}
            series={o.trend?.users}
            href="/admin/users"
          />
        ) : null}
        {o.jobs ? (
          <Kpi
            icon="briefcase"
            tone="amber"
            label="Live jobs"
            value={o.jobs.live}
            delta={`${n(o.jobs.pending)} waiting · ${n(o.jobs.declined)} declined`}
            series={o.trend?.jobs}
            href={'/admin/jobs?status=published' as Route}
          />
        ) : null}
        {o.applications ? (
          <Kpi
            icon="check"
            tone="emerald"
            label="Applications"
            value={o.applications.total}
            delta={`+${n(o.applications.thisWeek)} in 7 days`}
            series={o.trend?.applications}
          />
        ) : null}
        {o.organizations ? (
          <Kpi
            icon="building"
            tone="sky"
            label="Organizations"
            value={o.organizations.total}
            delta={`${n(o.organizations.verified)} verified · ${n(o.organizations.suspended)} suspended`}
            href="/admin/organizations"
          />
        ) : null}
      </section>

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]">
        <div className="min-w-0 space-y-6">
          {/* Attention queue */}
          <Panel
            title="Needs your attention"
            action={
              total ? (
                <span className="rounded-full bg-accent px-2.5 py-0.5 text-xs font-semibold text-accent-foreground">
                  {n(total)} waiting
                </span>
              ) : null
            }
          >
            {waiting.length ? (
              <ul className="divide-y divide-border">
                {waiting.map((q) => (
                  <li key={q.label}>
                    <Link
                      href={q.href}
                      className="group flex items-center gap-4 px-1 py-3 transition-colors hover:bg-muted/60 sm:px-2"
                    >
                      <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary">
                        <AdminIcon name={q.icon} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{q.label}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {q.hint}
                        </span>
                      </span>
                      <span className="text-lg font-semibold text-primary tabular-nums">
                        {n(q.count)}
                      </span>
                      <AdminIcon
                        name="arrow"
                        className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:text-primary"
                      />
                    </Link>
                  </li>
                ))}
              </ul>
            ) : (
              <div className="flex items-center gap-4 rounded-xl bg-success-soft p-4">
                <span className="flex size-10 items-center justify-center rounded-full bg-success text-white">
                  <AdminIcon name="check" />
                </span>
                <div>
                  <p className="text-sm font-medium text-success">Nothing is waiting</p>
                  <p className="text-xs text-muted-foreground">
                    New jobs, verification requests and reports show up here.
                  </p>
                </div>
              </div>
            )}
          </Panel>

          {o.trend ? <ActivityChart trend={o.trend} /> : null}
        </div>

        <div className="space-y-6">
          {o.community ? (
            <Panel title="Community">
              <dl className="grid grid-cols-2 gap-3">
                {(
                  [
                    ['Posts this week', o.community.postsThisWeek, 'message'],
                    ['Active walkers', o.community.walkers, 'walk'],
                    ['Live reels', o.community.reels, 'play'],
                    ['Running ads', o.community.liveAds, 'spark'],
                  ] as const
                ).map(([label, value, icon]) => (
                  <div key={label} className="rounded-xl bg-muted/70 p-3">
                    <dt className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <AdminIcon name={icon} className="size-3.5" />
                      {label}
                    </dt>
                    <dd className="mt-1 text-xl font-semibold tabular-nums">{n(value)}</dd>
                  </div>
                ))}
              </dl>
            </Panel>
          ) : null}

          {o.permissions.includes(P.SETTINGS_MANAGE) ? (
            <Panel
              title="Switches"
              action={
                <Link
                  href={'/admin/settings' as Route}
                  className="text-xs font-medium text-primary hover:underline"
                >
                  Manage
                </Link>
              }
            >
              <ul className="space-y-2 text-sm">
                {(
                  [
                    ['Feed', platform.modules.feed],
                    ['Messages', platform.modules.messages],
                  ] as const
                ).map(([label, on]) => (
                  <li key={label} className="flex items-center justify-between">
                    <span>{label}</span>
                    <StatusDot on={on} />
                  </li>
                ))}
                <li className="flex items-center justify-between">
                  <span>Search distance limit</span>
                  <span className="font-medium tabular-nums">{platform.maxSearchRadiusKm} km</span>
                </li>
                <li className="flex items-center justify-between">
                  <span>Site announcement</span>
                  <StatusDot
                    on={Boolean(platform.announcement)}
                    onLabel="Showing"
                    offLabel="None"
                  />
                </li>
              </ul>
            </Panel>
          ) : null}

          <Panel title="Quick actions">
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  ['/admin/import', 'Import places', 'download', Boolean(o.sectors)],
                  ['/admin/sectors', 'Open sectors', 'layers', Boolean(o.sectors)],
                  ['/admin/organizations', 'Verify orgs', 'building', Boolean(o.organizations)],
                  ['/admin/users', 'Find a user', 'users', Boolean(o.users)],
                  [
                    '/admin/settings',
                    'Settings',
                    'settings',
                    o.permissions.includes(P.SETTINGS_MANAGE),
                  ],
                  ['/admin/audit', 'Audit log', 'list', o.permissions.includes(P.AUDIT_READ)],
                ] as const
              )
                .filter(([, , , show]) => show)
                .map(([href, label, icon]) => (
                  <Link
                    key={href}
                    href={href as Route}
                    className="flex flex-col items-start gap-2 rounded-xl border border-border p-3 text-sm font-medium transition hover:-translate-y-0.5 hover:border-primary hover:text-primary hover:shadow-sm"
                  >
                    <AdminIcon name={icon} className="size-5 text-primary" />
                    {label}
                  </Link>
                ))}
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}

type Health = { state: 'checking' | 'ok' | 'degraded' | 'down' | 'unreachable' };

function useHealth(): Health {
  const [health, setHealth] = useState<Health>({ state: 'checking' });
  useEffect(() => {
    let live = true;
    api<{ data: { status: 'ok' | 'degraded' | 'down' } }>('/health/ready').then(
      (r) => live && setHealth({ state: r.data.status }),
      () => live && setHealth({ state: 'unreachable' }),
    );
    return () => {
      live = false;
    };
  }, []);
  return health;
}

function HealthPill({ health }: { health: Health }) {
  const text = {
    checking: 'Checking systems…',
    ok: 'All systems running',
    degraded: 'Some systems slow',
    down: 'A system is down',
    unreachable: 'Health check failed',
  }[health.state];
  const dot =
    health.state === 'ok'
      ? 'bg-emerald-300'
      : health.state === 'checking'
        ? 'bg-white/60'
        : 'bg-amber-300';
  return (
    <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1.5 text-xs font-medium backdrop-blur">
      <span aria-hidden className={cn('size-2 rounded-full', dot)} />
      {text}
    </span>
  );
}

function StatusDot({
  on,
  onLabel = 'On',
  offLabel = 'Off',
}: {
  on: boolean;
  onLabel?: string;
  offLabel?: string;
}) {
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium',
        on ? 'bg-success-soft text-success' : 'bg-muted text-muted-foreground',
      )}
    >
      <span
        aria-hidden
        className={cn('size-1.5 rounded-full', on ? 'bg-success' : 'bg-muted-foreground')}
      />
      {on ? onLabel : offLabel}
    </span>
  );
}

function Panel({
  title,
  action,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-base font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

const TONES = {
  violet: {
    tile: 'from-primary to-[#9b6bff] shadow-primary/30',
    bar: 'bg-primary',
    line: 'from-primary to-[#9b6bff]',
  },
  amber: {
    tile: 'from-accent to-[#ffb547] shadow-accent/30',
    bar: 'bg-accent',
    line: 'from-accent to-[#ffb547]',
  },
  emerald: {
    tile: 'from-emerald-500 to-teal-400 shadow-emerald-500/30',
    bar: 'bg-emerald-500',
    line: 'from-emerald-500 to-teal-400',
  },
  sky: {
    tile: 'from-sky-500 to-cyan-400 shadow-sky-500/30',
    bar: 'bg-sky-500',
    line: 'from-sky-500 to-cyan-400',
  },
} as const;

function Kpi({
  icon,
  tone,
  label,
  value,
  delta,
  series,
  href,
}: {
  icon: AdminIconName;
  tone: keyof typeof TONES;
  label: string;
  value: number;
  delta: string;
  series?: number[] | undefined;
  href?: Route;
}) {
  const t = TONES[tone];
  const body = (
    <div
      className={cn(
        'nf-card group relative flex h-full flex-col gap-4 overflow-hidden p-4 sm:p-5',
        href && 'nf-card-hover',
      )}
    >
      <div aria-hidden className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', t.line)} />
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate text-[11px] font-semibold tracking-wider text-muted-foreground uppercase sm:text-xs">
            {label}
          </p>
          <p className="mt-1 text-3xl font-bold tracking-tight tabular-nums sm:text-4xl">
            {n(value)}
          </p>
        </div>
        <span
          className={cn(
            'flex size-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br text-white shadow-lg transition group-hover:scale-110 group-hover:rotate-3 sm:size-11 sm:rounded-2xl [&_svg]:size-4 sm:[&_svg]:size-5',
            t.tile,
          )}
        >
          <AdminIcon name={icon} />
        </span>
      </div>
      <div className="mt-auto space-y-3">
        {series ? (
          <Sparkline values={series} label={`${label}, last 14 days`} barClass={t.bar} />
        ) : null}
        <p className="truncate rounded-lg bg-muted/70 px-2.5 py-1 text-xs font-medium text-muted-foreground">
          {delta}
        </p>
      </div>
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

/** Small daily bars for the last 14 days, for shape only (the chart below has the numbers). */
function Sparkline({
  values,
  label,
  barClass,
}: {
  values: number[];
  label: string;
  barClass: string;
}) {
  const max = Math.max(1, ...values);
  return (
    <div
      role="img"
      aria-label={`${label}: ${values.reduce((a, b) => a + b, 0)} in total`}
      className="flex h-9 items-end gap-[3px]"
    >
      {values.map((v, i) => (
        <span
          key={i}
          className={cn(
            'flex-1 rounded-t-[3px] transition-all',
            v ? barClass : 'bg-border/70',
            v && i < values.length - 1 && 'opacity-60',
          )}
          style={{ height: `${Math.max(8, (v / max) * 100)}%` }}
        />
      ))}
    </div>
  );
}

/** Daily counts for one chosen measure, as bars with a hover tooltip and a table view. */
function ActivityChart({ trend }: { trend: Trend }) {
  const [metric, setMetric] = useState<Metric>('users');
  const [hover, setHover] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const values = trend[metric];
  const info = METRICS.find((m) => m.key === metric)!;
  const max = Math.max(1, ...values);
  const total = values.reduce((a, b) => a + b, 0);
  const W = 640;
  const H = 180;
  const pad = { top: 12, bottom: 24, left: 4, right: 4 };
  const slot = (W - pad.left - pad.right) / values.length;
  const barW = Math.max(6, slot - 8);
  const y = (v: number) => pad.top + (H - pad.top - pad.bottom) * (1 - v / max);

  return (
    <Panel
      title="Activity, last 14 days"
      action={
        <button
          type="button"
          onClick={() => setTable((t) => !t)}
          className="text-xs font-medium text-primary hover:underline"
        >
          {table ? 'Show chart' : 'Show table'}
        </button>
      }
    >
      <div role="tablist" aria-label="Measure" className="mb-4 flex flex-wrap gap-1">
        {METRICS.map((m) => (
          <button
            key={m.key}
            role="tab"
            type="button"
            aria-selected={m.key === metric}
            onClick={() => setMetric(m.key)}
            className={cn(
              'rounded-full px-3 py-1 text-xs font-medium transition-colors',
              m.key === metric
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:text-foreground',
            )}
          >
            {m.label}
          </button>
        ))}
      </div>
      <p className="mb-2 text-sm text-muted-foreground">
        <span className="text-2xl font-semibold text-foreground tabular-nums">{n(total)}</span>{' '}
        {info.noun}
      </p>
      {table ? (
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-muted-foreground">
              <th className="py-1 font-medium">Day (UTC)</th>
              <th className="py-1 text-right font-medium">{info.label}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {trend.days.map((d, i) => (
              <tr key={d}>
                <td className="py-1">{shortDay(d)}</td>
                <td className="py-1 text-right tabular-nums">{n(values[i] ?? 0)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="relative">
          <svg
            viewBox={`0 0 ${W} ${H}`}
            className="h-48 w-full"
            role="img"
            aria-label={`${info.label} per day for the last 14 days, ${total} in total`}
            onMouseLeave={() => setHover(null)}
          >
            {[0.5, 1].map((f) => (
              <line
                key={f}
                x1={pad.left}
                x2={W - pad.right}
                y1={y(max * f)}
                y2={y(max * f)}
                className="stroke-border"
                strokeDasharray="3 4"
              />
            ))}
            <line
              x1={pad.left}
              x2={W - pad.right}
              y1={H - pad.bottom}
              y2={H - pad.bottom}
              className="stroke-border"
            />
            {values.map((v, i) => {
              const x = pad.left + i * slot + (slot - barW) / 2;
              const top = y(v);
              const height = Math.max(0, H - pad.bottom - top);
              return (
                <g key={trend.days[i]}>
                  <rect
                    x={pad.left + i * slot}
                    y={pad.top}
                    width={slot}
                    height={H - pad.top - pad.bottom}
                    fill="transparent"
                    onMouseEnter={() => setHover(i)}
                  />
                  {height > 0 ? (
                    <path
                      d={`M${x},${H - pad.bottom} V${top + Math.min(4, height)} q0,-${Math.min(4, height)} ${Math.min(4, barW / 2)},-${Math.min(4, height)} H${x + barW - Math.min(4, barW / 2)} q${Math.min(4, barW / 2)},0 ${Math.min(4, barW / 2)},${Math.min(4, height)} V${H - pad.bottom} Z`}
                      className={cn(
                        'pointer-events-none transition-opacity',
                        hover === null || hover === i ? 'fill-primary' : 'fill-primary/35',
                      )}
                    />
                  ) : null}
                  {i % 2 === 0 || i === values.length - 1 ? (
                    <text
                      x={pad.left + i * slot + slot / 2}
                      y={H - 6}
                      textAnchor="middle"
                      className="fill-muted-foreground text-[10px]"
                    >
                      {shortDay(trend.days[i]!)}
                    </text>
                  ) : null}
                </g>
              );
            })}
          </svg>
          {hover !== null ? (
            <div
              className="pointer-events-none absolute top-0 -translate-x-1/2 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs shadow-md"
              style={{ left: `${((hover + 0.5) / values.length) * 100}%` }}
            >
              <p className="text-muted-foreground">{shortDay(trend.days[hover]!)}</p>
              <p className="font-semibold tabular-nums">
                {n(values[hover] ?? 0)} {info.noun}
              </p>
            </div>
          ) : null}
        </div>
      )}
    </Panel>
  );
}
