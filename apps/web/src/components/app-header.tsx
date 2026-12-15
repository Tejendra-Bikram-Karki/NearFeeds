'use client';

import { ERROR_CODES } from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { api, type CurrentUser } from '../lib/api-client';
import type { Sector } from '../lib/types';
import { useApi } from '../lib/use-api';
import { Avatar, PROFILE_CHANGED } from './avatar';
import { Logo } from './logo';
import { MessagesBadge } from './messages-badge';
import { NotificationBell } from './notifications';
import { SpaceSwitcher, openSpaces, spaceOf } from './space-switcher';

const NAV: { href: Route; label: string }[] = [
  { href: '/dashboard', label: 'Home' },
  { href: '/feed' as Route, label: 'Feed' },
  { href: '/jobs', label: 'Find jobs' },
  { href: '/profile', label: 'My profile' },
  { href: '/applications', label: 'My jobs' },
  { href: '/employer', label: 'Organization' },
  { href: '/account' as Route, label: 'Account' },
];

/** Header for signed-in pages. Sends expired sessions back to login. */
export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const me = useApi<CurrentUser>('/me');
  const sectors = useApi<Sector[]>('/sectors');
  const spaces = openSpaces(sectors.data ?? []);
  const code = me.error?.code;
  const reloadMe = me.reload;

  useEffect(() => {
    window.addEventListener(PROFILE_CHANGED, reloadMe);
    return () => window.removeEventListener(PROFILE_CHANGED, reloadMe);
  }, [reloadMe]);

  useEffect(() => {
    const next = encodeURIComponent(pathname);
    if (code === ERROR_CODES.UNAUTHENTICATED) router.replace(`/login?next=${next}` as Route);
    if (code === ERROR_CODES.MFA_REQUIRED)
      router.replace(`/login/two-factor?next=${next}` as Route);
  }, [code, pathname, router]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    router.push('/login');
    router.refresh();
  };

  const isAdmin = (me.data?.platformRoles.length ?? 0) > 0;
  const nav = NAV.filter((item) => item.href !== '/employer' || me.data?.isEmployer);
  const links = isAdmin ? [...nav, { href: '/admin' as Route, label: 'Admin' }] : nav;

  return (
    <header className="sticky top-0 z-40 border-b border-border bg-surface/90 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-4">
          <Logo />
          <SpaceSwitcher
            active={spaceOf(pathname) ?? 'jobs'}
            open={spaces}
            className="hidden md:flex"
          />
        </div>
        <div className="flex items-center gap-3">
          {me.data ? <MessagesBadge /> : null}
          {me.data ? <NotificationBell /> : null}
          {me.data ? (
            <Link
              href={`/people/${me.data.id}` as Route}
              aria-label="View my profile"
              title={me.data.fullName}
              className="flex items-center gap-2 rounded-full p-0.5 pr-2 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <Avatar
                id={me.data.id}
                name={me.data.fullName}
                photoId={me.data.avatarId}
                className="size-8 text-xs"
              />
              <span className="hidden max-w-36 truncate sm:inline">{me.data.fullName}</span>
            </Link>
          ) : null}
          <Button variant="outline" size="sm" onClick={() => void logout()}>
            Log out
          </Button>
        </div>
      </div>
      {spaces.length > 1 ? (
        <div className="mx-auto max-w-5xl px-4 pt-2 md:hidden">
          <SpaceSwitcher active={spaceOf(pathname) ?? 'jobs'} open={spaces} className="w-fit" />
        </div>
      ) : null}
      <nav aria-label="Main" className="mx-auto max-w-5xl overflow-x-auto px-2 sm:px-4">
        <ul className="flex gap-1">
          {links.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'inline-block border-b-2 px-3 py-2.5 text-sm font-medium whitespace-nowrap',
                    active
                      ? 'border-primary text-primary'
                      : 'border-transparent text-muted-foreground hover:text-foreground',
                  )}
                >
                  {item.label}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </header>
  );
}
