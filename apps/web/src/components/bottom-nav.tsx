'use client';

import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { usePlatformConfig } from '../lib/platform';

const ICONS = {
  home: 'M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z',
  jobs: 'M4 8h16v11a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1zm5 0V5a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v3M4 13h16',
  feed: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Zm3 5h8M8 13h8M8 17h5',
  explore: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18Zm3.5-12.5-2 5-5 2 2-5z',
  messages: 'M4 5h16v11H8l-4 4z',
  me: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Zm-7 9a7 7 0 0 1 14 0',
} as const;

const isActive = (pathname: string, href: string) =>
  pathname === href || pathname.startsWith(`${href}/`);

/**
 * The app-style tab bar for phones on signed-in pages. It sits above the
 * home indicator (safe area) and hides on wide screens, where the header
 * tabs take over.
 */
export function BottomNav() {
  const pathname = usePathname();
  const platform = usePlatformConfig();
  const items: { href: Route; label: string; icon: keyof typeof ICONS }[] = [
    { href: '/dashboard', label: 'Home', icon: 'home' },
    { href: '/jobs', label: 'Jobs', icon: 'jobs' },
    platform.modules.feed
      ? { href: '/feed' as Route, label: 'Feed', icon: 'feed' }
      : { href: '/explore', label: 'Explore', icon: 'explore' },
    ...(platform.modules.messages
      ? [{ href: '/messages' as Route, label: 'Messages', icon: 'messages' as const }]
      : []),
    { href: '/profile', label: 'Me', icon: 'me' },
  ];
  return (
    <nav
      aria-label="App"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border/70 bg-surface/90 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_-12px_rgb(102_41_250/0.25)] backdrop-blur-xl md:hidden"
    >
      <ul className="mx-auto flex max-w-md items-stretch justify-around px-2">
        {items.map((item) => {
          const active = isActive(pathname, item.href);
          return (
            <li key={item.href} className="flex-1">
              <Link
                href={item.href}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex flex-col items-center gap-0.5 py-2 text-[11px] font-medium transition active:scale-95',
                  active ? 'text-primary' : 'text-muted-foreground',
                )}
              >
                <span
                  className={cn(
                    'flex h-7 w-12 items-center justify-center rounded-full transition',
                    active && 'bg-primary/12',
                  )}
                >
                  <svg
                    viewBox="0 0 24 24"
                    aria-hidden
                    className="size-[22px]"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2.2 : 1.8}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    <path d={ICONS[item.icon]} />
                  </svg>
                </span>
                {item.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
