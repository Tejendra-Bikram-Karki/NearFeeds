'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Badge, buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Avatar, mediaUrl } from '@/components/avatar';
import { api } from '@/lib/api-client';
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
  const { data: p, error } = useApi<PersonProfile>(`/people/${userId}`);
  const [asOthers, setAsOthers] = useState(false);
  const { modules } = usePlatformConfig();

  if (error) {
    return (
      <Alert tone="danger">
        {error.status === 404 ? 'This profile is not available.' : error.message}
      </Alert>
    );
  }
  if (!p) return <p className="text-sm text-muted-foreground">Loading profile…</p>;

  const owner = p.isMe && !asOthers;
  // What a stranger sees of my own profile: work history only when it is public.
  const showWork = p.isMe ? !asOthers || p.visibility === 'public' : p.workVisible;
  const firstName = p.name.split(/\s+/)[0] ?? p.name;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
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
              <Link href="/profile" className={buttonVariants({ size: 'sm', variant: 'outline' })}>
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
        <div className="relative h-32 bg-gradient-to-r from-primary/80 via-primary/50 to-success/50 sm:h-44">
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
              className="relative z-10 size-24 border-4 border-surface text-2xl sm:size-32 sm:text-3xl"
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
          <h1 id="person-name" className="mt-3 text-2xl font-semibold tracking-tight">
            {p.name}
          </h1>
          {p.headline ? <p className="mt-0.5 text-base">{p.headline}</p> : null}
          <p className="mt-1 text-sm text-muted-foreground">
            {[
              p.area ? `📍 ${p.area}` : null,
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
                    <span aria-hidden>🏢</span>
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
                      className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-lg"
                    >
                      💼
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
                      className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted text-lg"
                    >
                      🎓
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
            🔒
          </span>
          <p className="mt-1">
            {p.isMe ? 'Your' : `${firstName}'s`} experience and skills are private.
          </p>
        </div>
      )}
      {!p.isMe ? (
        <div className="flex justify-end">
          <ReportButton targetType="user" targetId={p.id} label="Report this person" />
        </div>
      ) : null}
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
