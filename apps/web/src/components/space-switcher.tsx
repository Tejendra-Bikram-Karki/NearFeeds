import { cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';

export type Space = 'jobs' | 'explore';

const SPACES: { key: Space; href: Route; label: string; icon: string }[] = [
  { key: 'jobs', href: '/jobs', label: 'Jobs', icon: '💼' },
  { key: 'explore', href: '/explore' as Route, label: 'Explore', icon: '🧭' },
];

/**
 * Switches between the two top-level spaces: Jobs, and Explore, which holds
 * every other open sector (nearby places, Walk Together, Earn) as cards.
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

/** Which spaces the open sectors make available: Explore once any sector beyond jobs is open. */
export function openSpaces(sectors: { slug: string; kind: string }[]): Space[] {
  const spaces: Space[] = ['jobs'];
  if (sectors.some((s) => s.kind !== 'job')) spaces.push('explore');
  return spaces;
}

export function spaceOf(pathname: string): Space | null {
  if (['/explore', '/walk', '/earn', '/events', '/my-events'].some((p) => pathname.startsWith(p)))
    return 'explore';
  if (pathname.startsWith('/jobs') || pathname.startsWith('/applications')) return 'jobs';
  return null;
}
