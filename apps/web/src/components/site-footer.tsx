import { APP_NAME } from '@nearfeeds/constants';
import type { Route } from 'next';
import Link from 'next/link';
import { paymentsOpen } from '../lib/payments-server';
import { Logo } from './logo';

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
export async function SiteFooter() {
  // Pricing is only linked while NearFeeds takes payments.
  const payments = await paymentsOpen();
  const hide = (href: string) => !payments && href === '/pricing';
  return (
    <footer className="mt-8 border-t border-border bg-surface">
      <div className="relative mx-auto grid max-w-6xl gap-8 px-4 py-14 sm:px-6 md:grid-cols-[1.3fr_repeat(3,1fr)]">
        <div>
          <Logo />
          <p className="mt-3 max-w-xs text-sm leading-6 text-muted-foreground">
            Jobs, places and people near you.
          </p>
        </div>
        {COLUMNS.map((c) => (
          <nav key={c.title} aria-label={c.title}>
            <h2 className="text-sm font-semibold">{c.title}</h2>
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
            © {new Date().getFullYear()} {APP_NAME}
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
        </div>
      </div>
    </footer>
  );
}
