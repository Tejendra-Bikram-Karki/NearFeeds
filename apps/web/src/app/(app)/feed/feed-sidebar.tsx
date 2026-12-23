'use client';

import { Icon, type IconName } from '@/components/icon';
import type { Route } from 'next';
import Link from 'next/link';
import { Avatar, mediaUrl } from '@/components/avatar';
import type { CurrentUser } from '@/lib/api-client';
import { usePlatformConfig } from '@/lib/platform';
import type { PersonProfile } from '@/lib/types';
import { useApi } from '@/lib/use-api';

/**
 * My card at the left of the feed, the way LinkedIn shows it: cover, photo,
 * name and headline, a couple of numbers and quick links to my own things.
 */
export function FeedProfileCard({ me }: { me: CurrentUser }) {
  const profile = useApi<PersonProfile>(`/people/${me.id}`);
  const p = profile.data;
  const href = `/people/${me.id}` as Route;
  return (
    <section aria-label="Your profile" className="nf-card overflow-hidden">
      <div
        aria-hidden
        className="nf-hero h-16 bg-cover bg-center"
        style={p?.coverId ? { backgroundImage: `url(${mediaUrl(p.coverId)})` } : undefined}
      />
      <div className="-mt-9 px-4 pb-4 text-center">
        <Link href={href} className="inline-block rounded-full" tabIndex={-1} aria-hidden>
          <Avatar
            id={me.id}
            name={me.fullName}
            photoId={me.avatarId}
            className="size-[4.5rem] border-4 border-surface text-lg shadow-sm"
          />
        </Link>
        <Link href={href} className="mt-1 block font-semibold hover:underline">
          {me.fullName}
        </Link>
        <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground">
          {p ? (p.headline ?? 'Add a headline so people know you') : '\u00a0'}
        </p>
        {p?.area ? (
          <p className="mt-1 text-xs text-muted-foreground">
            <Icon name="map-pin" /> {p.area}
          </p>
        ) : null}
      </div>
      <dl className="border-t border-border px-4 py-3 text-xs">
        <div className="flex justify-between gap-2">
          <dt className="text-muted-foreground">Your posts</dt>
          <dd className="font-semibold text-primary">{p?.postCount ?? '–'}</dd>
        </div>
        <div className="mt-1.5 flex justify-between gap-2">
          <dt className="text-muted-foreground">Skills listed</dt>
          <dd className="font-semibold text-primary">{p?.skills.length ?? '–'}</dd>
        </div>
      </dl>
      <Link
        href="/profile"
        className="block border-t border-border px-4 py-3 text-xs font-semibold hover:bg-muted"
      >
        Improve your profile
      </Link>
    </section>
  );
}

/** Quick ways from the feed to the rest of NearFeeds. */
export function FeedShortcuts() {
  const platform = usePlatformConfig();
  const links: { href: Route; icon: IconName; label: string; show?: boolean }[] = [
    { href: '/applications', icon: 'clipboard-list', label: 'My jobs' },
    { href: '/jobs', icon: 'search', label: 'Find jobs nearby' },
    {
      href: '/messages' as Route,
      icon: 'message-circle',
      label: 'Messages',
      show: platform.modules.messages,
    },
    { href: '/walk' as Route, icon: 'footprints', label: 'Walk together' },
    { href: '/explore' as Route, icon: 'compass', label: 'Explore places' },
  ];
  return (
    <nav aria-label="Shortcuts" className="nf-card p-2">
      <ul className="space-y-0.5 text-sm">
        {links
          .filter((l) => l.show !== false)
          .map((l) => (
            <li key={l.href}>
              <Link
                href={l.href}
                className="flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <span aria-hidden className="grid size-7 place-items-center rounded-lg bg-muted">
                  <Icon name={l.icon} />
                </span>
                {l.label}
              </Link>
            </li>
          ))}
      </ul>
    </nav>
  );
}
