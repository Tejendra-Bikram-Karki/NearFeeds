import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Logo } from '../../components/logo';

const POINTS = [
  ['📍', 'Jobs ranked by fit and distance from the place you choose'],
  ['📈', 'Every application tracked, from screening to interview to offer'],
  ['🔒', 'Your exact location and contact details stay private'],
] as const;

/** Signed-in and sign-in pages stay out of search results. */
export const metadata: Metadata = { robots: { index: false, follow: false } };

/** Sign-in pages: the form, with a brand panel beside it on wide screens. */
export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1fr_1.1fr]">
      <aside className="nf-hero relative hidden overflow-hidden p-12 lg:flex lg:flex-col lg:justify-between">
        <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -bottom-24 size-96 rounded-full bg-accent/30 blur-3xl"
        />
        <p className="relative text-xl font-semibold tracking-tight">NearFeeds</p>
        <div className="relative">
          <h2 className="max-w-md text-4xl leading-tight font-bold tracking-tight">
            Opportunities <span className="nf-gradient-text">around you.</span>
          </h2>
          <ul className="mt-8 max-w-md space-y-4">
            {POINTS.map(([icon, text]) => (
              <li key={text} className="flex items-start gap-3 text-base opacity-95">
                <span
                  aria-hidden
                  className="nf-glass flex size-9 shrink-0 items-center justify-center rounded-xl"
                >
                  {icon}
                </span>
                <span className="pt-1.5">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <p className="relative text-sm opacity-75">
          Made for job seekers, neighbours and businesses everywhere.
        </p>
      </aside>
      <div className="flex flex-col items-center px-4 py-10 sm:py-16 lg:justify-center">
        <Logo />
        <main className="mt-8 w-full max-w-md rounded-2xl border border-border bg-surface p-6 shadow-xl shadow-primary/5 sm:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
