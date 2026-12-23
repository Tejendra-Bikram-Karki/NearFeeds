'use client';

import {
  APPLICATION_FINAL_STATUSES,
  type ApplicationStatus,
  INTERVIEW_MODE_LABELS,
  type InterviewMode,
  LABELS,
} from '@nearfeeds/constants';
import { Badge, Card, Progress, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { api, type CurrentUser } from '../../../lib/api-client';
import { useApi } from '../../../lib/use-api';
import {
  MISSING_LABEL,
  type CandidateProfile,
  type MyApplication,
  type MyOrganization,
  formatWhen,
} from '../../../lib/types';
import { VerificationBadge } from '../../../components/verification-badge';
import { openSpaces } from '../../../components/space-switcher';
import type { JobCard, Sector } from '../../../lib/types';

/** The best-matching live jobs around the profile's location. */
function PickedForYou() {
  const [jobs, setJobs] = useState<JobCard[] | null>(null);
  useEffect(() => {
    api<{ data: JobCard[] }>('/discovery/jobs', {
      body: { origin: 'profile', radiusKm: 25, sort: 'best', limit: 4 },
    }).then(
      (res) => setJobs(res.data),
      () => setJobs([]),
    );
  }, []);
  if (!jobs?.length) return null;
  return (
    <Card
      title="Jobs that match your profile"
      description="Sorted by match and distance from your area"
    >
      <ul className="grid gap-3 sm:grid-cols-2">
        {jobs.map((j) => (
          <li key={j.id} className="min-w-0">
            <Link
              href={`/jobs/${j.id}` as Route}
              className="group flex h-full items-start justify-between gap-3 rounded-xl border border-border p-3 transition hover:border-primary"
            >
              <span className="min-w-0">
                <span className="block truncate font-medium group-hover:text-primary">
                  {j.title}
                </span>
                <span className="block truncate text-xs text-muted-foreground">
                  {[
                    j.organization.name,
                    j.area,
                    j.distanceKm !== null ? `${j.distanceKm} km` : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
              </span>
              {j.match ? (
                <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-xs font-semibold text-success">
                  {Math.round(j.match.score)}% match
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/jobs" className={`${buttonVariants({ variant: 'outline', size: 'sm' })} mt-4`}>
        See all jobs near you
      </Link>
    </Card>
  );
}

const SPACE_CARDS = [
  {
    key: 'jobs',
    href: '/jobs',
    icon: '💼',
    title: 'Find work',
    text: 'Jobs near you, ranked by fit and distance.',
  },
  {
    key: 'explore',
    href: '/explore',
    icon: '🧭',
    title: 'Explore nearby',
    text: 'Cafes, restaurants, stays, shops, offers and tours around you.',
  },
  {
    key: 'walk',
    href: '/walk',
    icon: '🚶',
    title: 'Walk together',
    text: 'Find people nearby who want company on a walk.',
  },
  {
    key: 'events',
    href: '/events',
    icon: '📅',
    title: 'Events',
    text: 'Hackathons, meetups, matches and gigs near you. Host your own.',
  },
  {
    key: 'earn',
    href: '/earn',
    icon: '🎬',
    title: 'Earn',
    text: 'Watch short reels, share your own and collect points.',
  },
] as const;

/** Which home cards the open sectors make available. */
function openCards(sectors: Sector[]): string[] {
  const keys = openSpaces(sectors) as string[];
  for (const slug of ['walk', 'events', 'earn'])
    if (sectors.some((s) => s.slug === slug)) keys.push(slug);
  return keys;
}

const STAT_TONES = [
  'from-primary to-[#9b6bff]',
  'from-accent to-[#ffb547]',
  'from-emerald-500 to-teal-400',
];

export function Dashboard() {
  const me = useApi<CurrentUser>('/me');
  const profile = useApi<CandidateProfile>('/candidates/me');
  const orgs = useApi<MyOrganization[]>('/me/organizations');
  const apps = useApi<MyApplication[]>('/me/applications?limit=100');
  const unread = useApi<{ unread: number }>('/me/notifications/unread-count');
  const sectors = useApi<Sector[]>('/sectors');
  const spaces = openCards(sectors.data ?? []);
  const active = apps.data?.filter(
    (a) => !APPLICATION_FINAL_STATUSES.includes(a.status as ApplicationStatus),
  );
  const interviews = (apps.data ?? [])
    .filter((a) => a.nextInterview && new Date(a.nextInterview.scheduledAt) > new Date())
    .sort((a, b) => a.nextInterview!.scheduledAt.localeCompare(b.nextInterview!.scheduledAt));
  const next = interviews[0];
  const stats: { label: string; value: number | undefined; href: Route }[] = [
    { label: 'Active applications', value: active?.length, href: '/applications' },
    {
      label: 'Upcoming interviews',
      value: apps.data ? interviews.length : undefined,
      href: '/applications',
    },
    { label: 'Unread updates', value: unread.data?.unread, href: '/notifications' as Route },
  ];

  const firstName = me.data?.fullName.split(' ')[0];
  return (
    <div className="space-y-6">
      <section className="nf-hero relative overflow-hidden rounded-3xl p-6 shadow-xl shadow-primary/10 sm:p-8">
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <h1 className="relative text-2xl font-bold tracking-tight sm:text-3xl">
          {firstName ? (
            <>
              Namaste, <span className="nf-gradient-text">{firstName}</span>
            </>
          ) : (
            'Welcome'
          )}
        </h1>
        <p className="relative mt-1 max-w-xl text-sm text-white/75">
          Find work near you, follow your applications, or hire for your business.
        </p>
        <div className="relative mt-5 flex flex-wrap gap-2">
          <Link
            href="/jobs"
            className={cn(
              buttonVariants(),
              'border-0 bg-surface text-primary shadow-lg shadow-black/10 hover:bg-primary-soft',
            )}
          >
            Find jobs nearby
          </Link>
          <Link
            href={(me.data?.isEmployer ? '/employer' : '/account') as Route}
            className={cn(
              buttonVariants({ variant: 'outline' }),
              'border-white/25 bg-white/10 text-white backdrop-blur hover:bg-white/20',
            )}
          >
            {me.data?.isEmployer ? 'My organization' : 'Run a business? Turn on organization mode'}
          </Link>
        </div>
      </section>

      {spaces.length > 1 ? (
        <nav
          aria-label="What do you want to do?"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[repeat(auto-fit,minmax(13rem,1fr))]"
        >
          {SPACE_CARDS.filter((c) => spaces.includes(c.key)).map((c) => (
            <Link
              key={c.key}
              href={c.href as Route}
              className="nf-card nf-card-hover group flex items-start gap-3 p-4"
            >
              <span
                aria-hidden
                className="flex size-11 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary/15 to-accent/15 text-2xl transition group-hover:scale-110 group-hover:rotate-6"
              >
                {c.icon}
              </span>
              <span>
                <span className="block font-semibold group-hover:text-primary">{c.title}</span>
                <span className="block text-sm text-muted-foreground">{c.text}</span>
              </span>
            </Link>
          ))}
        </nav>
      ) : null}

      <div className="grid grid-cols-3 gap-3">
        {stats.map((s, i) => (
          <Link
            key={s.label}
            href={s.href}
            className="nf-card nf-card-hover relative overflow-hidden p-4 sm:p-5"
          >
            <span
              aria-hidden
              className={cn('absolute inset-x-0 top-0 h-1 bg-gradient-to-r', STAT_TONES[i % 3])}
            />
            <p className="text-3xl font-bold tracking-tight tabular-nums">
              {s.value ?? <span className="inline-block h-7 w-8 animate-pulse rounded bg-muted" />}
            </p>
            <p className="mt-1 text-xs text-muted-foreground sm:text-sm">{s.label}</p>
          </Link>
        ))}
      </div>

      {next?.nextInterview ? (
        <Link
          href="/applications"
          className="nf-card nf-card-hover flex items-center gap-4 border-primary/30 bg-gradient-to-r from-primary/10 to-accent/10 p-5"
        >
          <span aria-hidden className="text-3xl">
            📅
          </span>
          <span className="min-w-0">
            <span className="block text-sm font-medium text-primary">Next interview</span>
            <span className="block font-semibold">
              {next.job.title} at {next.job.organization.name}
            </span>
            <span className="block text-sm text-muted-foreground">
              {formatWhen(next.nextInterview.scheduledAt)} ·{' '}
              {INTERVIEW_MODE_LABELS[next.nextInterview.mode as InterviewMode]}
            </span>
          </span>
        </Link>
      ) : null}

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

        {me.data?.isEmployer ? (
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
        ) : null}
      </div>

      {profile.data?.location ? <PickedForYou /> : null}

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
