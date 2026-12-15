import { cn } from '@nearfeeds/ui';

const TONES = [
  'bg-primary-soft text-primary',
  'bg-success-soft text-success',
  'bg-warning-soft text-warning',
  'bg-danger-soft text-danger',
  'bg-muted text-foreground',
];

/** Fired on window after I change my photo, so the header can refresh. */
export const PROFILE_CHANGED = 'nearfeeds:profile-changed';

/** Where the browser loads a profile photo or cover image from. */
export const mediaUrl = (documentId: string) => `/api/v1/media/${documentId}`;

/**
 * The person's profile photo, or their initials in a colour picked from their
 * id, so each person looks the same everywhere.
 */
export function Avatar({
  id,
  name,
  photoId,
  className,
}: {
  id: string;
  name: string;
  photoId?: string | null;
  className?: string;
}) {
  const base = 'inline-flex size-11 shrink-0 items-center justify-center rounded-full';
  if (photoId) {
    return (
      // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URLs
      <img
        src={mediaUrl(photoId)}
        alt=""
        aria-hidden
        loading="lazy"
        decoding="async"
        className={cn(base, 'bg-muted object-cover', className)}
      />
    );
  }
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
      className={cn(base, 'text-sm font-semibold', TONES[hash % TONES.length], className)}
    >
      {initials}
    </span>
  );
}
