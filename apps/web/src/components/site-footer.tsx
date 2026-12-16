import { APP_NAME } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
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
export function SiteFooter({ status }: { status?: ReactNode }) {
  return (
    <footer className="nf-hero relative mt-8 overflow-hidden">
      <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0 opacity-40" />
      <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-[1.3fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-6 text-white/65">
            Opportunities around you. Jobs ranked by fit and distance, and a pipeline your whole
            team can run.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
              {c.title}
            </h2>
            <ul className="mt-4 space-y-2.5 text-sm text-white/70">
              {c.links.map(([href, label]) => (
                <li key={label}>
                  <Link href={href as Route} className="transition hover:text-white">
                    {label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>
      <div className="relative border-t border-white/10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-5 text-xs text-white/55 sm:px-6">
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
            ].map(([href, label]) => (
              <Link key={href} href={href as Route} className="transition hover:text-white">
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
