import { cn } from '@nearfeeds/ui';

const TONES = [
  'bg-primary-soft text-primary',
  'bg-success-soft text-success',
  'bg-warning-soft text-warning',
  'bg-danger-soft text-danger',
  'bg-muted text-foreground',
];

/** Initials in a colour picked from the person's id, so each person looks the same everywhere. */
export function Avatar({ id, name, className }: { id: string; name: string; className?: string }) {
  const initials =
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]!.toUpperCase())
      .join('') || '?';
  let hash = 0;
  for (const ch of id) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0;
  return (
    <span
      aria-hidden
      className={cn(
        'inline-flex size-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold',
        TONES[hash % TONES.length],
        className,
      )}
    >
      {initials}
    </span>
  );
}
