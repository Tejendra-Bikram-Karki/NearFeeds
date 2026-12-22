import { APP_NAME } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { paymentsOpen } from '../lib/payments-server';
import { Logo } from './logo';
import type { ReactNode } from 'react';

const COLUMNS: { title: string; links: [string, string][] }[] = [
  {
    title: 'Job seekers',
    links: [
      ['/jobs', 'Find jobs near you'],
      ['/explore', 'Explore near you'],
      ['/register', 'Create a profile'],
      ['/feed', 'Community feed'],
      ['/applications', 'My jobs'],
    ],
  },
  {
    title: 'Employers',
    links: [
      ['/employer', 'Post a job'],
      ['/employer', 'Find candidates'],
      ['/pricing', 'Pricing'],
      ['/#how', 'How hiring works'],
    ],
  },
  {
    title: 'Popular searches',
    links: [
      ['/jobs', 'Jobs near me'],
      ['/explore', 'Places near me'],
      ['/jobs/in/kathmandu', 'Jobs in Kathmandu'],
      ['/jobs/in/greater-london', 'Jobs in London'],
      ['/jobs/category/it-software', 'IT and software jobs'],
      ['/jobs/category/accounting-finance', 'Accounting jobs'],
    ],
  },
];

/** The footer for public pages, with crawlable links to the main searches. */
export async function SiteFooter({ status }: { status?: ReactNode }) {
  // Pricing is only linked while NearFeeds takes payments.
  const payments = await paymentsOpen();
  const hide = (href: string) => !payments && href === '/pricing';
  return (
    <footer className="relative mt-8 overflow-hidden border-t border-primary/10 bg-gradient-to-b from-[#f3eeff] to-surface">
      <div
        aria-hidden
        className="nf-hero-grid-soft pointer-events-none absolute inset-0 opacity-60"
      />
      <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-[1.3fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
            Opportunities around you. Jobs ranked by fit and distance, and a pipeline your whole
            team can run.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-xs font-semibold tracking-[0.18em] text-primary uppercase">
              {c.title}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-muted-foreground">
              {c.links
                .filter(([href]) => !hide(href))
                .map(([href, label]) => (
                  <li key={label}>
                    <Link href={href as Route} className="transition hover:text-primary">
                      {label}
                    </Link>
                  </li>
                ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="relative border-t border-border">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-muted-foreground sm:px-6">
          <span>
            © {new Date().getFullYear()} {APP_NAME}. Built for every neighbourhood in the world.
          </span>
          <nav aria-label="About NearFeeds" className="flex flex-wrap gap-4">
            {[
              ['/p/about', 'About'],
              ['/pricing', 'Pricing'],
              ['/p/terms', 'Terms'],
              ['/p/privacy', 'Privacy'],
              ['/p/refunds', 'Refunds'],
            ]
              .filter(([href]) => !hide(href!))
              .map(([href, label]) => (
                <Link key={href} href={href as Route} className="transition hover:text-primary">
                  {label}
                </Link>
              ))}
          </nav>
          {status}
        </div>
      </div>
    </footer>
  );
}
