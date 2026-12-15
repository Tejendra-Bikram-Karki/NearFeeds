import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';

import { isBusinessKind } from '@nearfeeds/constants';

export type Space = 'jobs' | 'explore' | 'walk' | 'earn';

const SPACES: { key: Space; href: Route; label: string; icon: string }[] = [
  { key: 'jobs', href: '/jobs', label: 'Jobs', icon: '💼' },
  { key: 'explore', href: '/explore' as Route, label: 'Explore', icon: '🧭' },
  { key: 'walk', href: '/walk' as Route, label: 'Walk Together', icon: '🚶' },
  { key: 'earn', href: '/earn' as Route, label: 'Earn', icon: '🎬' },
];

/**
 * Switches between the platform's spaces: jobs, nearby places, and (when an
 * admin opens it) Walk Together. Only spaces that are open are shown.
 */
export function SpaceSwitcher({
  active,
  open,
  className,
}: {
  active: Space | null;
  open: Space[];
  className?: string;
}) {
  const shown = SPACES.filter((s) => s.key === 'jobs' || open.includes(s.key));
  if (shown.length < 2) return null;
  return (
    <nav aria-label="Spaces" className={cn('flex rounded-full bg-muted p-1 text-sm', className)}>
      {shown.map((s) => (
        <Link
          key={s.key}
          href={s.href}
          aria-current={active === s.key ? 'page' : undefined}
          className={cn(
            'flex items-center gap-1.5 rounded-full px-3 py-1.5 font-medium whitespace-nowrap transition',
            active === s.key
              ? 'bg-surface text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )}
        >
          <span aria-hidden>{s.icon}</span>
          {s.label}
        </Link>
      ))}
    </nav>
  );
}

/** Which spaces the open sectors make available. */
export function openSpaces(sectors: { slug: string; kind: string }[]): Space[] {
  const spaces: Space[] = ['jobs'];
  if (sectors.some((s) => isBusinessKind(s.kind))) spaces.push('explore');
  if (sectors.some((s) => s.slug === 'walk')) spaces.push('walk');
  if (sectors.some((s) => s.slug === 'earn')) spaces.push('earn');
  return spaces;
}

export function spaceOf(pathname: string): Space | null {
  if (pathname.startsWith('/explore')) return 'explore';
  if (pathname.startsWith('/walk')) return 'walk';
  if (pathname.startsWith('/earn')) return 'earn';
  if (pathname.startsWith('/jobs') || pathname.startsWith('/applications')) return 'jobs';
  return null;
}
