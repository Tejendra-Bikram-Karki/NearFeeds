import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import type { BrowseList } from '../lib/browse';
import { jsonLdString, siteUrl } from '../lib/seo';
import { hasSessionCookie } from '../lib/session';
import { JobCardView } from './job-card';
import { SiteFooter } from './site-footer';
import { SiteHeader } from './site-header';

/**
 * A server-rendered job list for search engines and people: breadcrumbs,
 * a heading, the jobs, plain page links and related searches.
 */
export async function BrowseView({
  path,
  crumbs,
  heading,
  intro,
  list,
  searchHref,
  related,
}: {
  /** Page path without query, e.g. /jobs/in/pokhara. */
  path: string;
  crumbs: { name: string; path: string }[];
  heading: string;
  intro: string;
  list: BrowseList;
  /** The interactive search for the same thing. */
  searchHref: string;
  related: { title: string; links: { label: string; href: string; count?: number }[] }[];
}) {
  const signedIn = await hasSessionCookie();
  const base = siteUrl();
  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: `${base}${c.path}`,
      })),
    },
    {
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      name: heading,
      numberOfItems: list.total,
      itemListElement: list.jobs.map((j, i) => ({
        '@type': 'ListItem',
        position: (list.page - 1) * 20 + i + 1,
        url: `${base}/jobs/${j.id}`,
        name: j.title,
      })),
    },
  ];
  const pageHref = (n: number) => (n === 1 ? path : `${path}?page=${n}`) as Route;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="jobs" />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <nav aria-label="Breadcrumb" className="text-sm text-muted-foreground">
          <ol className="flex flex-wrap items-center gap-1.5">
            {crumbs.map((c, i) => (
              <li key={c.path} className="flex items-center gap-1.5">
                {i ? <span aria-hidden>/</span> : null}
                {i === crumbs.length - 1 ? (
                  <span aria-current="page" className="text-foreground">
                    {c.name}
                  </span>
                ) : (
                  <Link href={c.path as Route} className="hover:text-foreground">
                    {c.name}
                  </Link>
                )}
              </li>
            ))}
          </ol>
        </nav>
        <div className="mt-4 flex flex-wrap items-end justify-between gap-4">
          <div className="max-w-3xl">
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{heading}</h1>
            <p className="mt-2 text-muted-foreground">{intro}</p>
          </div>
          <Link href={searchHref as Route} className={buttonVariants()}>
            Search by distance
          </Link>
        </div>

        <p className="mt-6 text-sm font-medium">
          {list.total === 0
            ? 'No open jobs right now.'
            : `${list.total.toLocaleString('en-IN')} open ${list.total === 1 ? 'job' : 'jobs'}`}
          {list.pages > 1 ? ` · page ${list.page} of ${list.pages}` : ''}
        </p>
        {list.jobs.length ? (
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {list.jobs.map((j) => (
              <JobCardView key={j.id} job={j} />
            ))}
          </div>
        ) : (
          <div className="mt-3 rounded-2xl border border-dashed border-border bg-surface p-8 text-center">
            <p className="font-medium">New jobs are posted every day.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              {signedIn
                ? 'Keep your profile up to date so employers nearby can find you.'
                : 'Create a free profile and employers nearby can find you.'}
            </p>
            <Link
              href={signedIn ? '/profile' : '/register'}
              className={cn(buttonVariants({ size: 'sm' }), 'mt-4')}
            >
              {signedIn ? 'Update your profile' : 'Create a profile'}
            </Link>
          </div>
        )}

        {list.pages > 1 ? (
          <nav aria-label="Pages" className="mt-6 flex items-center justify-between gap-3">
            {list.page > 1 ? (
              <Link
                href={pageHref(list.page - 1)}
                rel="prev"
                className={buttonVariants({ variant: 'outline' })}
              >
                ← Newer jobs
              </Link>
            ) : (
              <span />
            )}
            {list.page < list.pages ? (
              <Link
                href={pageHref(list.page + 1)}
                rel="next"
                className={buttonVariants({ variant: 'outline' })}
              >
                Older jobs →
              </Link>
            ) : null}
          </nav>
        ) : null}

        {related.map((r) =>
          r.links.length ? (
            <section key={r.title} className="mt-12" aria-label={r.title}>
              <h2 className="text-lg font-semibold">{r.title}</h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {r.links.map((l) => (
                  <li key={l.href}>
                    <Link
                      href={l.href as Route}
                      className="inline-flex items-center gap-2 rounded-full border border-border bg-surface px-3 py-1.5 text-sm hover:border-primary/40 hover:text-primary"
                    >
                      {l.label}
                      {l.count ? (
                        <span className="rounded-full bg-muted px-1.5 text-xs text-muted-foreground">
                          {l.count}
                        </span>
                      ) : null}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null,
        )}
      </main>
      <SiteFooter />
    </div>
  );
}
