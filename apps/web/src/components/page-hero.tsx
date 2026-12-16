import { cn } from '@nearfeeds/ui';
import type { ReactNode } from 'react';

/**
 * The deep-violet banner that opens a page, in the admin-console theme: an
 * eyebrow, a title, a line of text, actions and an optional side panel.
 */
export function PageHero({
  eyebrow,
  title,
  description,
  children,
  aside,
  className,
}: {
  eyebrow?: ReactNode;
  title: ReactNode;
  description?: ReactNode;
  children?: ReactNode;
  aside?: ReactNode;
  className?: string;
}) {
  return (
    <section
      className={cn(
        'nf-hero relative overflow-hidden rounded-3xl px-6 py-8 shadow-xl shadow-primary/10 sm:px-10 sm:py-10',
        className,
      )}
    >
      <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
      <div
        className={cn(
          'relative grid gap-8',
          aside ? 'lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center' : '',
        )}
      >
        <div className="min-w-0 animate-nf-fade-up">
          {eyebrow ? (
            <p className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
              {eyebrow}
            </p>
          ) : null}
          <h1 className="mt-2 text-3xl font-bold tracking-tight text-balance sm:text-4xl">
            {title}
          </h1>
          {description ? (
            <p className="mt-3 max-w-2xl text-base text-white/75">{description}</p>
          ) : null}
          {children ? <div className="mt-6">{children}</div> : null}
        </div>
        {aside ? <div className="relative">{aside}</div> : null}
      </div>
    </section>
  );
}

/** A small glass number tile for use on a PageHero. */
export function HeroStat({
  label,
  value,
  icon,
}: {
  label: string;
  value: ReactNode;
  icon?: string;
}) {
  return (
    <div className="nf-glass rounded-2xl px-4 py-3">
      <p className="flex items-center gap-1.5 text-xs text-white/70">
        {icon ? <span aria-hidden>{icon}</span> : null}
        {label}
      </p>
      <p className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</p>
    </div>
  );
}

/** A section heading with an eyebrow and an optional link on the right. */
export function SectionHead({
  eyebrow,
  title,
  id,
  action,
  description,
}: {
  eyebrow?: string;
  title: string;
  id?: string;
  action?: ReactNode;
  description?: string;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        {eyebrow ? (
          <p className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
            {eyebrow}
          </p>
        ) : null}
        <h2 id={id} className="mt-1 text-2xl font-bold tracking-tight sm:text-3xl">
          {title}
        </h2>
        {description ? <p className="mt-1 text-sm text-muted-foreground">{description}</p> : null}
      </div>
      {action}
    </div>
  );
}
