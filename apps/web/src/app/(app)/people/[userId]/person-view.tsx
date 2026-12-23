'use client';

import { Icon, type IconName } from '@/components/icon';
import { LABELS } from '@nearfeeds/constants';
import { Badge, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar, mediaUrl } from '@/components/avatar';
import { api, type CurrentUser } from '@/lib/api-client';
import type { FeedPost, PersonProfile } from '@/lib/types';
import { usePlatformConfig } from '@/lib/platform';
import { useApi } from '@/lib/use-api';
import { ReportButton } from '@/components/report-button';
import { PostCard } from '../../feed/post-card';

const monthYear = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

function span(start: string, end: string | null) {
  const from = new Date(start);
  const to = end ? new Date(end) : new Date();
  const months = Math.max(
    1,
    (to.getFullYear() - from.getFullYear()) * 12 + to.getMonth() - from.getMonth() + 1,
  );
  const y = Math.floor(months / 12);
  const m = months % 12;
  const length = [y ? `${y} yr${y > 1 ? 's' : ''}` : '', m ? `${m} mo${m > 1 ? 's' : ''}` : '']
    .filter(Boolean)
    .join(' ');
  return `${monthYear(start)} – ${end ? monthYear(end) : 'Present'} · ${length}`;
}

const label = <T extends Record<string, string>>(map: T, key: string | null) =>
  key ? (map[key as keyof T] ?? key) : null;

/** A member's profile, as LinkedIn shows it: cover, photo, headline, activity and work history. */
export function PersonView({ userId }: { userId: string }) {
  // "/people/me" is a handy link to my own profile: resolve it to my id first.
  const self = useApi<CurrentUser>(userId === 'me' ? '/me' : null);
  const id = userId === 'me' ? (self.data?.id ?? null) : userId;
  const { data: p, error: loadError } = useApi<PersonProfile>(id ? `/people/${id}` : null);
  const error = loadError ?? self.error;
  const [asOthers, setAsOthers] = useState(false);
  const { modules } = usePlatformConfig();

  if (error) {
    // A mistyped or removed profile link gets a plain sentence, never a validation message.
    const missing = error.status === 404 || error.status === 400;
    return (
      <div className="mx-auto max-w-xl nf-card p-8 text-center">
        <p className="text-3xl" aria-hidden>
          <Icon name="search" />
        </p>
        <p className="mt-2 font-semibold">
          {missing ? 'This profile is not available.' : error.message}
        </p>
        <p className="mt-1 text-sm text-muted-foreground">
          {missing
            ? 'The link may be wrong, or the member closed their account.'
            : 'Please try again in a moment.'}
        </p>
        <Link href={'/feed' as Route} className={cn(buttonVariants({ size: 'sm' }), 'mt-4')}>
          Back to the feed
        </Link>
      </div>
    );
  }
  if (!p) return <ProfileSkeleton />;

  const owner = p.isMe && !asOthers;
  // What a stranger sees of my own profile: work history only when it is public.
  const showWork = p.isMe ? !asOthers || p.visibility === 'public' : p.workVisible;
  const firstName = p.name.split(/\s+/)[0] ?? p.name;

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <div className="min-w-0 space-y-4">
        {p.isMe ? (
          <div
            className={cn(
              'flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm',
              asOthers ? 'border-primary bg-primary-soft' : 'border-border bg-surface',
            )}
          >
            <p>
              {asOthers
                ? 'You are seeing your profile as other members see it.'
                : p.visibility === 'public'
                  ? 'Your profile is public: members can see your experience and skills.'
                  : 'Only you can see your experience and skills. Others see your name, headline, area and posts.'}
            </p>
            <div className="flex gap-2">
              {!asOthers && p.visibility !== 'public' ? (
                <Link
                  href="/profile"
                  className={buttonVariants({ size: 'sm', variant: 'outline' })}
                >
                  Make it public
                </Link>
              ) : null}
              <button
                type="button"
                aria-pressed={asOthers}
                onClick={() => setAsOthers((v) => !v)}
                className={buttonVariants({ size: 'sm', variant: asOthers ? 'primary' : 'ghost' })}
              >
                {asOthers ? 'Back to my view' : 'View as others'}
              </button>
            </div>
          </div>
        ) : null}

        <section
          aria-labelledby="person-name"
          className="overflow-hidden rounded-2xl border border-border bg-surface shadow-sm"
        >
          <div className="nf-hero relative h-32 sm:h-44">
            {p.coverId ? (
              // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URLs
              <img
                src={mediaUrl(p.coverId)}
                alt=""
                className="absolute inset-0 size-full object-cover"
              />
            ) : null}
          </div>
          <div className="px-4 pb-5 sm:px-6">
            <div className="-mt-12 flex flex-wrap items-end justify-between gap-3 sm:-mt-16">
              <Avatar
                id={p.id}
                name={p.name}
                photoId={p.avatarId}
                className="relative z-10 size-24 border-4 border-surface text-2xl shadow-sm sm:size-36 sm:text-4xl"
              />
              <div className="flex flex-wrap gap-2 pt-14 sm:pt-0">
                {owner ? (
                  <>
                    <Link href="/profile" className={buttonVariants({ size: 'sm' })}>
                      Edit profile
                    </Link>
                    <Link
                      href={'/profile#photos' as Route}
                      className={buttonVariants({ size: 'sm', variant: 'outline' })}
                    >
                      Change photos
                    </Link>
                  </>
                ) : modules.messages && (p.canMessage || asOthers) ? (
                  <Link
                    href={`/messages/new?to=${p.id}` as Route}
                    aria-disabled={asOthers || undefined}
                    className={cn(
                      buttonVariants({ size: 'sm' }),
                      asOthers && 'pointer-events-none opacity-60',
                    )}
                  >
                    Message
                  </Link>
                ) : null}
              </div>
            </div>
            <h1
              id="person-name"
              className="mt-3 text-2xl font-bold tracking-tight sm:text-[1.7rem]"
            >
              {p.name}
            </h1>
            {p.headline ? (
              <p className="mt-0.5 text-base text-foreground/90">{p.headline}</p>
            ) : null}
            <p className="mt-1 text-sm text-muted-foreground">
              {[
                p.area,
                `Member since ${monthYear(p.memberSince)}`,
                `${p.postCount} post${p.postCount === 1 ? '' : 's'}`,
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
            {p.organizations.length ? (
              <ul className="mt-3 flex flex-wrap gap-2">
                {p.organizations.map((o) => (
                  <li key={o.slug}>
                    <Link
                      href={`/companies/${o.slug}` as Route}
                      className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-sm hover:bg-primary-soft"
                    >
                      <Icon name="building" />
                      {o.title ? `${o.title} at ` : ''}
                      {o.name}
                      {o.verification === 'verified' ? (
                        <span className="text-primary" title="Verified employer">
                          ✓
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </section>

        {showWork && p.about ? (
          <Section title="About">
            <p className="text-sm whitespace-pre-wrap">{p.about}</p>
          </Section>
        ) : null}

        {modules.feed ? (
          <Activity userId={p.id} firstName={owner ? 'You' : firstName} count={p.postCount} />
        ) : null}

        {showWork ? (
          <>
            <Section
              title="Experience"
              action={owner ? <EditLink href="/profile#experience" /> : null}
              empty={owner ? 'Add your work experience so employers nearby can find you.' : null}
            >
              {p.experiences.length ? (
                <ol className="divide-y divide-border">
                  {p.experiences.map((e) => (
                    <li key={e.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                      <span
                        aria-hidden
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-lg"
                      >
                        <Icon name="briefcase" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold">{e.title}</p>
                        <p className="text-sm">
                          {[e.companyName, label(LABELS.employmentType, e.employmentType)]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {span(e.startDate, e.endDate)}
                          {e.location ? ` · ${e.location}` : ''}
                        </p>
                        {e.description ? (
                          <p className="mt-1.5 text-sm whitespace-pre-wrap">{e.description}</p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
            </Section>

            <Section
              title="Education"
              action={owner ? <EditLink href="/profile#education" /> : null}
              empty={owner ? 'Add your school, college or training.' : null}
            >
              {p.educations.length ? (
                <ol className="divide-y divide-border">
                  {p.educations.map((e) => (
                    <li key={e.id} className="flex gap-3 py-3 first:pt-0 last:pb-0">
                      <span
                        aria-hidden
                        className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-lg"
                      >
                        <Icon name="graduation-cap" />
                      </span>
                      <div className="min-w-0">
                        <p className="font-semibold">{e.institution}</p>
                        <p className="text-sm">
                          {[label(LABELS.educationLevel, e.level), e.fieldOfStudy]
                            .filter(Boolean)
                            .join(' · ')}
                        </p>
                        {e.startYear || e.endYear ? (
                          <p className="text-xs text-muted-foreground">
                            {[e.startYear, e.endYear ?? 'Present'].filter(Boolean).join(' – ')}
                          </p>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ol>
              ) : null}
            </Section>

            <Section
              title="Skills"
              action={owner ? <EditLink href="/profile#skills" /> : null}
              empty={owner ? 'Add skills like cooking, driving or accounting.' : null}
            >
              {p.skills.length ? (
                <ul className="flex flex-wrap gap-2">
                  {p.skills.map((s) => (
                    <li key={s.id}>
                      <Badge>{s.name}</Badge>
                    </li>
                  ))}
                </ul>
              ) : null}
            </Section>

            {p.languages.length ? (
              <Section title="Languages">
                <ul className="space-y-1 text-sm">
                  {p.languages.map((l) => (
                    <li key={l.code}>
                      <span className="font-medium">{l.name}</span>{' '}
                      <span className="text-muted-foreground">
                        · {label(LABELS.proficiency, l.proficiency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </Section>
            ) : null}
          </>
        ) : (
          <div className="rounded-2xl border border-dashed border-border p-5 text-center text-sm text-muted-foreground">
            <span aria-hidden className="text-2xl">
              <Icon name="lock" />
            </span>
            <p className="mt-1">
              {p.isMe ? 'Your' : `${firstName}'s`} experience and skills are private.
            </p>
          </div>
        )}
      </div>

      <aside className="space-y-4 lg:sticky lg:top-32 lg:self-start">
        {owner ? (
          <ProfileStrength p={p} />
        ) : (
          <section aria-label={`About ${firstName}`} className="nf-card p-4">
            <h2 className="text-sm font-semibold">About {firstName}</h2>
            <dl className="mt-3 space-y-2 text-sm">
              {p.area ? (
                <div className="flex gap-2">
                  <dt aria-hidden>
                    <Icon name="map-pin" />
                  </dt>
                  <dd>{p.area}</dd>
                </div>
              ) : null}
              <div className="flex gap-2">
                <dt aria-hidden>
                  <Icon name="calendar" />
                </dt>
                <dd>Member since {monthYear(p.memberSince)}</dd>
              </div>
              <div className="flex gap-2">
                <dt aria-hidden>
                  <Icon name="notebook-pen" />
                </dt>
                <dd>
                  {p.postCount} post{p.postCount === 1 ? '' : 's'} on the feed
                </dd>
              </div>
            </dl>
            {modules.messages && p.canMessage && !p.isMe ? (
              <Link
                href={`/messages/new?to=${p.id}` as Route}
                className={cn(buttonVariants({ size: 'sm', variant: 'outline' }), 'mt-4 w-full')}
              >
                <Icon name="mail" /> Send {firstName} a message
              </Link>
            ) : null}
          </section>
        )}
        <section aria-label="Explore nearby" className="nf-card overflow-hidden">
          <div className="nf-hero px-4 py-3">
            <p className="text-sm font-semibold">Nearby on NearFeeds</p>
            <p className="text-xs text-white/75">Jobs, posts and people to walk with.</p>
          </div>
          <ul className="p-2 text-sm">
            {[
              { href: '/jobs', icon: 'search' as IconName, label: 'Jobs near you' },
              { href: '/feed', icon: 'newspaper' as IconName, label: 'Nearby feed' },
              { href: '/walk', icon: 'footprints' as IconName, label: 'Walk together' },
            ].map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href as Route}
                  className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Icon name={l.icon} />
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </section>
        {!p.isMe ? (
          <div className="flex justify-end">
            <ReportButton targetType="user" targetId={p.id} label="Report this person" />
          </div>
        ) : null}
      </aside>
    </div>
  );
}

/** How complete my profile is, with the next things to add, like LinkedIn's profile strength. */
function ProfileStrength({ p }: { p: PersonProfile }) {
  const steps: { done: boolean; label: string; href: string }[] = [
    { done: Boolean(p.avatarId), label: 'Add a profile photo', href: '/profile#photos' },
    { done: Boolean(p.headline), label: 'Write a headline', href: '/profile' },
    { done: Boolean(p.about), label: 'Say a little about yourself', href: '/profile' },
    { done: p.experiences.length > 0, label: 'Add your experience', href: '/profile#experience' },
    { done: p.educations.length > 0, label: 'Add your education', href: '/profile#education' },
    { done: p.skills.length >= 3, label: 'List at least 3 skills', href: '/profile#skills' },
    { done: Boolean(p.coverId), label: 'Add a cover photo', href: '/profile#photos' },
  ];
  const done = steps.filter((s) => s.done).length;
  const pct = Math.round((done / steps.length) * 100);
  const level = pct === 100 ? 'All-star' : pct >= 70 ? 'Strong' : pct >= 40 ? 'Growing' : 'Starter';
  const todo = steps.filter((s) => !s.done);
  return (
    <section aria-labelledby="strength-title" className="nf-card p-4">
      <div className="flex items-baseline justify-between gap-2">
        <h2 id="strength-title" className="text-sm font-semibold">
          Profile strength
        </h2>
        <span className="text-xs font-semibold text-primary">{level}</span>
      </div>
      <div
        role="progressbar"
        aria-label="Profile strength"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={pct}
        className="mt-2 h-2 overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-500"
          style={{ width: `${pct}%` }}
        />
      </div>
      <p className="mt-1.5 text-xs text-muted-foreground">
        {done} of {steps.length} done. Complete profiles get more replies from employers nearby.
      </p>
      {todo.length ? (
        <ul className="mt-3 space-y-1 text-sm">
          {todo.slice(0, 3).map((s) => (
            <li key={s.label}>
              <Link
                href={s.href as Route}
                className="flex items-center gap-2 rounded-lg px-2 py-1.5 hover:bg-muted"
              >
                <span
                  aria-hidden
                  className="grid size-5 place-items-center rounded-full border border-dashed border-primary/50 text-xs text-primary"
                >
                  +
                </span>
                {s.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm">Your profile is complete.</p>
      )}
    </section>
  );
}

function ProfileSkeleton() {
  return (
    <div aria-busy className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_18rem]">
      <p className="sr-only">Loading profile…</p>
      <div className="space-y-4">
        <div className="h-80 animate-pulse rounded-2xl border border-border bg-surface" />
        <div className="h-40 animate-pulse rounded-2xl border border-border bg-surface" />
      </div>
      <div className="hidden h-56 animate-pulse rounded-2xl border border-border bg-surface lg:block" />
    </div>
  );
}

function Section({
  title,
  action,
  empty,
  children,
}: {
  title: string;
  action?: React.ReactNode;
  empty?: string | null;
  children?: React.ReactNode;
}) {
  if (!children && !empty) return null;
  return (
    <section
      aria-label={title}
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
    >
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">{title}</h2>
        {action}
      </div>
      {children ?? <p className="text-sm text-muted-foreground">{empty}</p>}
    </section>
  );
}

function EditLink({ href }: { href: string }) {
  return (
    <Link
      href={href as Route}
      className="rounded-full px-3 py-1 text-sm font-medium text-primary hover:bg-primary-soft"
    >
      Edit
    </Link>
  );
}

const PREVIEW = 2;

/** The person's latest posts, with "Show all" to page through the rest. */
function Activity({
  userId,
  firstName,
  count,
}: {
  userId: string;
  firstName: string;
  count: number;
}) {
  const [posts, setPosts] = useState<FeedPost[] | null>(null);
  const [cursor, setCursor] = useState<string | null>(null);
  const [all, setAll] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api<{ data: FeedPost[]; meta: { nextCursor: string | null } }>(`/feed?authorId=${userId}`).then(
      (res) => {
        if (cancelled) return;
        setPosts(res.data);
        setCursor(res.meta.nextCursor);
      },
      () => !cancelled && setPosts([]),
    );
    return () => {
      cancelled = true;
    };
  }, [userId]);

  const more = async () => {
    if (!cursor) return;
    setLoading(true);
    try {
      const res = await api<{ data: FeedPost[]; meta: { nextCursor: string | null } }>(
        `/feed?authorId=${userId}&before=${cursor}`,
      );
      setPosts((prev) => [...(prev ?? []), ...res.data]);
      setCursor(res.meta.nextCursor);
    } finally {
      setLoading(false);
    }
  };

  const shown = posts ? (all ? posts : posts.slice(0, PREVIEW)) : [];
  return (
    <section
      aria-label="Activity"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-6"
    >
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-lg font-semibold">Activity</h2>
        <span className="text-sm text-muted-foreground">
          {count} post{count === 1 ? '' : 's'}
        </span>
      </div>
      {posts === null ? (
        <p className="text-sm text-muted-foreground">Loading posts…</p>
      ) : posts.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          {firstName === 'You' ? 'You have not' : `${firstName} has not`} posted yet.
          {firstName === 'You' ? (
            <>
              {' '}
              <Link href={'/feed' as Route} className="text-primary hover:underline">
                Share an update
              </Link>
            </>
          ) : null}
        </p>
      ) : (
        <div className="space-y-3">
          {shown.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              onDeleted={(id) => setPosts((prev) => prev?.filter((x) => x.id !== id) ?? null)}
            />
          ))}
          {!all && (posts.length > PREVIEW || cursor) ? (
            <button
              type="button"
              onClick={() => setAll(true)}
              className="w-full rounded-xl py-2 text-sm font-semibold text-muted-foreground hover:bg-muted"
            >
              Show all posts →
            </button>
          ) : all && cursor ? (
            <button
              type="button"
              disabled={loading}
              onClick={() => void more()}
              className="w-full rounded-xl py-2 text-sm font-semibold text-muted-foreground hover:bg-muted"
            >
              {loading ? 'Loading…' : 'Show more posts'}
            </button>
          ) : null}
        </div>
      )}
    </section>
  );
}
