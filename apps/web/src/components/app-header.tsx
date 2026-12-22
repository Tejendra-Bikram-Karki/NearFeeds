'use client';

import { ERROR_CODES } from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import { SESSION_ENDED_EVENT, api, type CurrentUser } from '../lib/api-client';
import { fullLoad } from '../lib/full-load';
import type { Sector } from '../lib/types';
import { usePlatformConfig } from '../lib/platform';
import { useApi } from '../lib/use-api';
import { Avatar, PROFILE_CHANGED } from './avatar';
import { Logo } from './logo';
import { MessagesBadge } from './messages-badge';
import { NotificationBell } from './notifications';
import { SpaceSwitcher, openSpaces, spaceOf } from './space-switcher';

interface NavItem {
  href: Route;
  label: string;
  icon: string;
}

const NAV: NavItem[] = [
  { href: '/dashboard', label: 'Home', icon: '🏠' },
  { href: '/feed' as Route, label: 'Feed', icon: '📰' },
  { href: '/jobs', label: 'Find jobs', icon: '🔎' },
  { href: '/profile', label: 'My profile', icon: '🪪' },
  { href: '/applications', label: 'My jobs', icon: '📋' },
  { href: '/employer', label: 'Organization', icon: '🏢' },
  { href: '/account' as Route, label: 'Account', icon: '⚙️' },
];

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/**
 * Header for signed-in pages. On wide screens it shows the spaces and a row
 * of tabs; on phones the tabs move into a menu behind a button. Sends people
 * whose session has ended back to log in, wherever the API first notices it.
 */
export function AppHeader() {
  const router = useRouter();
  const pathname = usePathname();
  const me = useApi<CurrentUser>('/me');
  const sectors = useApi<Sector[]>('/sectors');
  const spaces = openSpaces(sectors.data ?? []);
  const platform = usePlatformConfig();
  const [menuOpen, setMenuOpen] = useState(false);
  const [headerHeight, setHeaderHeight] = useState(64);
  const headerRef = useRef<HTMLElement>(null);
  const [menuPath, setMenuPath] = useState(pathname);
  const code = me.error?.code;
  const reloadMe = me.reload;

  // Close the menu after navigating.
  if (menuPath !== pathname) {
    setMenuPath(pathname);
    setMenuOpen(false);
  }

  useEffect(() => {
    window.addEventListener(PROFILE_CHANGED, reloadMe);
    // Check the session again when people come back to the tab.
    const onVisible = () => {
      if (document.visibilityState === 'visible') reloadMe();
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.removeEventListener(PROFILE_CHANGED, reloadMe);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [reloadMe]);

  useEffect(() => {
    const toLogin = () =>
      router.replace(
        `/login?next=${encodeURIComponent(`${window.location.pathname}${window.location.search}`)}` as Route,
      );
    window.addEventListener(SESSION_ENDED_EVENT, toLogin);
    return () => window.removeEventListener(SESSION_ENDED_EVENT, toLogin);
  }, [router]);

  useEffect(() => {
    const next = encodeURIComponent(`${pathname}${window.location.search}`);
    if (code === ERROR_CODES.UNAUTHENTICATED) router.replace(`/login?next=${next}` as Route);
    if (code === ERROR_CODES.MFA_REQUIRED)
      router.replace(`/login/two-factor?next=${next}` as Route);
  }, [code, pathname, router]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
    };
    window.addEventListener('keydown', onKey);
    if (headerRef.current) setHeaderHeight(headerRef.current.offsetHeight);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = overflow;
    };
  }, [menuOpen]);

  const logout = async () => {
    await api('/auth/logout', { method: 'POST' }).catch(() => undefined);
    fullLoad('/login');
  };

  const isAdmin = (me.data?.platformRoles.length ?? 0) > 0;
  const nav = NAV.filter(
    (item) =>
      (item.href !== '/employer' || me.data?.isEmployer) &&
      (item.href !== '/feed' || platform.modules.feed),
  );
  const links: NavItem[] = isAdmin
    ? [...nav, { href: '/admin' as Route, label: 'Admin', icon: '🛡️' }]
    : nav;
  const space = spaceOf(pathname) ?? 'jobs';

  return (
    <>
      <header
        ref={headerRef}
        className="sticky top-0 z-40 border-b border-border/70 bg-surface/80 shadow-[0_1px_12px_-6px_rgb(102_41_250/0.15)] backdrop-blur-xl"
      >
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Logo />
            <SpaceSwitcher active={space} open={spaces} className="hidden md:flex" />
          </div>
          <div className="flex items-center gap-1 sm:gap-3">
            {me.data && platform.modules.messages ? <MessagesBadge /> : null}
            {me.data ? <NotificationBell /> : null}
            {me.data ? (
              <Link
                href={`/people/${me.data.id}` as Route}
                aria-label="View my profile"
                title={me.data.fullName}
                className="flex items-center gap-2 rounded-full p-0.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground md:pr-2"
              >
                <Avatar
                  id={me.data.id}
                  name={me.data.fullName}
                  photoId={me.data.avatarId}
                  className="size-8 text-xs"
                />
                <span className="hidden max-w-36 truncate md:inline">{me.data.fullName}</span>
              </Link>
            ) : null}
            <Button
              variant="outline"
              size="sm"
              className="hidden md:inline-flex"
              onClick={() => void logout()}
            >
              Log out
            </Button>
            <button
              type="button"
              aria-label={menuOpen ? 'Close menu' : 'Open menu'}
              aria-expanded={menuOpen}
              aria-controls="app-menu"
              onClick={() => setMenuOpen((v) => !v)}
              className="flex size-10 items-center justify-center rounded-full text-foreground hover:bg-muted md:hidden"
            >
              <svg
                aria-hidden
                viewBox="0 0 24 24"
                className="size-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
              >
                {menuOpen ? (
                  <path d="M6 6l12 12M18 6L6 18" />
                ) : (
                  <path d="M4 7h16M4 12h16M4 17h16" />
                )}
              </svg>
            </button>
          </div>
        </div>
        {spaces.length > 1 ? (
          <div className="mx-auto max-w-5xl px-4 pb-2 md:hidden">
            <SpaceSwitcher
              active={space}
              open={spaces}
              className="w-full [&>a]:flex-1 [&>a]:justify-center"
            />
          </div>
        ) : null}
        <nav
          aria-label="Main"
          className="mx-auto hidden max-w-5xl overflow-x-auto px-2 sm:px-4 md:block"
        >
          <ul className="flex gap-1 pb-2">
            {links.map((item) => {
              const active = isActive(pathname, item.href);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? 'page' : undefined}
                    className={cn(
                      'inline-block rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-all',
                      active
                        ? 'bg-gradient-to-r from-primary to-[#9b6bff] text-white shadow-md shadow-primary/30'
                        : 'text-muted-foreground hover:bg-primary/5 hover:text-primary',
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
      {menuOpen ? (
        <div className="fixed inset-0 z-30 md:hidden" style={{ paddingTop: headerHeight }}>
          <div
            aria-hidden
            onClick={() => setMenuOpen(false)}
            className="absolute inset-0 bg-black/40"
          />
          <div
            id="app-menu"
            className="animate-nf-fade-up relative max-h-full overflow-y-auto rounded-b-3xl border-b border-border bg-surface px-4 pt-3 pb-6 shadow-2xl"
          >
            {me.data ? (
              <Link
                href={`/people/${me.data.id}` as Route}
                className="flex items-center gap-3 rounded-2xl bg-muted/60 p-3"
              >
                <Avatar
                  id={me.data.id}
                  name={me.data.fullName}
                  photoId={me.data.avatarId}
                  className="size-11 text-sm"
                />
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{me.data.fullName}</span>
                  <span className="block text-xs text-muted-foreground">
                    View my public profile
                  </span>
                </span>
              </Link>
            ) : null}
            <nav aria-label="Main" className="mt-3">
              <ul className="grid gap-1">
                {links.map((item) => {
                  const active = isActive(pathname, item.href);
                  return (
                    <li key={item.href}>
                      <Link
                        href={item.href}
                        aria-current={active ? 'page' : undefined}
                        className={cn(
                          'flex items-center gap-3 rounded-xl px-3 py-3 text-base font-medium',
                          active
                            ? 'bg-primary-soft text-primary'
                            : 'text-foreground hover:bg-muted',
                        )}
                      >
                        <span aria-hidden className="w-6 text-center text-lg">
                          {item.icon}
                        </span>
                        {item.label}
                        {active ? (
                          <span aria-hidden className="ml-auto size-2 rounded-full bg-primary" />
                        ) : null}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </nav>
            <Button variant="outline" className="mt-4 w-full" onClick={() => void logout()}>
              Log out
            </Button>
          </div>
        </div>
      ) : null}
    </>
  );
}
