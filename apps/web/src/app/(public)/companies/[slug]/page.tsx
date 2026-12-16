import { countryName, LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { CompanyMark, JobCardView } from '@/components/job-card';
import { HeroStat, SectionHead } from '@/components/page-hero';
import { ListingCardView } from '@/components/listing-card';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import { jsonLdString, siteUrl, summary } from '@/lib/seo';
import type { JobCard, ListingCard } from '@/lib/types';
import { ReportButton } from '@/components/report-button';
import { VerificationBadge } from '@/components/verification-badge';

interface PublicOrganization {
  id: string;
  slug: string;
  name: string;
  type: keyof typeof LABELS.organizationType;
  industry: string | null;
  size: keyof typeof LABELS.companySize | null;
  description: string | null;
  website: string | null;
  foundedYear: number | null;
  verification: 'unverified' | 'pending' | 'verified' | 'rejected';
  branches: {
    id: string;
    name: string;
    isHeadquarters: boolean;
    location: {
      municipality: string | null;
      district: string | null;
      province: string | null;
      countryCode: string | null;
    };
  }[];
}

const load = cache(async (slug: string): Promise<PublicOrganization | null> => {
  const base = (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(
    /\/$/,
    '',
  );
  const res = await fetch(`${base}/organizations/${encodeURIComponent(slug)}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return null;
  const body = (await res.json()) as { data: PublicOrganization };
  return body.data;
});

async function loadListings(slug: string): Promise<ListingCard[]> {
  const base = (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(
    /\/$/,
    '',
  );
  const res = await fetch(`${base}/organizations/${encodeURIComponent(slug)}/listings`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return [];
  return ((await res.json()) as { data: ListingCard[] }).data;
}

async function loadJobs(slug: string): Promise<JobCard[]> {
  const base = (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(
    /\/$/,
    '',
  );
  const res = await fetch(`${base}/organizations/${encodeURIComponent(slug)}/jobs`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return [];
  return ((await res.json()) as { data: JobCard[] }).data;
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const org = await load((await params).slug);
  if (!org) return { title: 'Company not found', robots: { index: false } };
  const title = `${org.name}: jobs and company profile`;
  const description = org.description
    ? summary(org.description)
    : `See open jobs at ${org.name} and where they hire, on NearFeeds.`;
  const url = `/companies/${org.slug}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: 'website', url, title, description },
  };
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const org = await load(slug);
  if (!org) notFound();
  const [jobs, listings] = await Promise.all([loadJobs(slug), loadListings(slug)]);

  const base = siteUrl();
  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: org.name,
    url: `${base}/companies/${org.slug}`,
    ...(org.description ? { description: org.description } : {}),
    ...(org.website ? { sameAs: [org.website] } : {}),
    ...(org.foundedYear ? { foundingDate: String(org.foundedYear) } : {}),
    address: org.branches
      .filter((b) => b.location.municipality || b.location.district)
      .slice(0, 10)
      .map((b) => ({
        '@type': 'PostalAddress',
        ...(b.location.municipality ? { addressLocality: b.location.municipality } : {}),
        ...(b.location.district ? { addressRegion: b.location.district } : {}),
        ...(b.location.countryCode ? { addressCountry: b.location.countryCode } : {}),
      })),
  };

  const facts = [
    LABELS.organizationType[org.type],
    org.industry,
    org.size ? LABELS.companySize[org.size] : null,
    org.foundedYear ? `Founded ${org.foundedYear}` : null,
  ].filter(Boolean);
  const head = org.branches.find((b) => b.isHeadquarters) ?? org.branches[0];
  const hq = head ? place(head.location) : '';

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-10 px-4 py-8 sm:px-6">
        <section className="nf-hero relative overflow-hidden rounded-3xl px-6 py-8 shadow-xl shadow-primary/10 sm:px-10 sm:py-10">
          <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
          <div className="relative grid gap-8 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
            <div className="flex min-w-0 flex-col gap-5 sm:flex-row sm:items-center">
              <CompanyMark
                name={org.name}
                className="size-20 shrink-0 rounded-2xl text-2xl ring-4 ring-white/15"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
                  {LABELS.organizationType[org.type]}
                  {org.industry ? ` · ${org.industry}` : ''}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-3">
                  <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{org.name}</h1>
                  {org.verification === 'verified' ? <VerificationBadge status="verified" /> : null}
                </div>
                <div className="mt-3 flex flex-wrap gap-2 text-xs">
                  {[
                    org.size ? LABELS.companySize[org.size] : null,
                    org.foundedYear ? `Founded ${org.foundedYear}` : null,
                  ]
                    .filter(Boolean)
                    .map((f) => (
                      <span key={String(f)} className="nf-glass rounded-full px-3 py-1">
                        {f}
                      </span>
                    ))}
                  {hq ? (
                    <span className="nf-glass rounded-full px-3 py-1">
                      <span aria-hidden>📍 </span>
                      {hq}
                    </span>
                  ) : null}
                  {org.website ? (
                    <a
                      href={org.website}
                      rel="nofollow noopener"
                      target="_blank"
                      className="nf-glass rounded-full px-3 py-1 hover:bg-white/15"
                    >
                      <span aria-hidden>🔗 </span>
                      {org.website.replace(/^https?:\/\//, '').replace(/\/$/, '')}
                    </a>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="grid grid-cols-3 gap-3">
              <HeroStat icon="💼" label="Open jobs" value={jobs.length} />
              <HeroStat icon="📍" label="Locations" value={org.branches.length} />
              <HeroStat icon="🛍️" label="Listings" value={listings.length} />
            </div>
          </div>
        </section>

        <div className="grid gap-8 lg:grid-cols-[minmax(0,1fr)_20rem]">
          <div className="min-w-0 space-y-10">
            <section aria-labelledby="jobs-head" className="space-y-4">
              <SectionHead
                eyebrow="Hiring now"
                title="Open jobs"
                id="jobs-head"
                description={
                  jobs.length
                    ? `${jobs.length} ${jobs.length === 1 ? 'role' : 'roles'} you can apply for today.`
                    : undefined
                }
              />
              {jobs.length ? (
                <ul className="space-y-3">
                  {jobs.map((job) => (
                    <li key={job.id}>
                      <JobCardView job={job} />
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="nf-card p-8 text-center">
                  <p className="text-3xl" aria-hidden>
                    🌱
                  </p>
                  <p className="mt-2 font-medium">No open jobs right now.</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Check back soon, or browse other jobs near you.
                  </p>
                </div>
              )}
            </section>
            {listings.length ? (
              <section aria-labelledby="listings-head" className="space-y-4">
                <SectionHead
                  eyebrow="Visit them"
                  title="Places, offers and trips"
                  id="listings-head"
                />
                <ul className="grid gap-4 sm:grid-cols-2">
                  {listings.map((l) => (
                    <li key={l.id}>
                      <ListingCardView listing={l} />
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
          </div>

          <aside className="space-y-4 lg:sticky lg:top-20 lg:self-start">
            {org.description ? (
              <section className="nf-card p-6">
                <h2 className="font-semibold">About</h2>
                <p className="mt-2 text-sm leading-relaxed whitespace-pre-line text-muted-foreground">
                  {org.description}
                </p>
              </section>
            ) : null}
            {facts.length ? (
              <section className="nf-card p-6">
                <h2 className="font-semibold">At a glance</h2>
                <dl className="mt-3 space-y-2 text-sm">
                  <Fact label="Type" value={LABELS.organizationType[org.type]} />
                  {org.industry ? <Fact label="Industry" value={org.industry} /> : null}
                  {org.size ? <Fact label="Size" value={LABELS.companySize[org.size]} /> : null}
                  {org.foundedYear ? (
                    <Fact label="Founded" value={String(org.foundedYear)} />
                  ) : null}
                </dl>
              </section>
            ) : null}
            {org.branches.length ? (
              <section className="nf-card p-6">
                <h2 className="font-semibold">Locations</h2>
                <ul className="mt-3 space-y-3">
                  {org.branches.map((b) => (
                    <li key={b.id} className="flex gap-3 text-sm">
                      <span
                        aria-hidden
                        className="grid size-9 shrink-0 place-items-center rounded-xl bg-primary/10"
                      >
                        {b.isHeadquarters ? '🏢' : '📍'}
                      </span>
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-2 font-medium">
                          {b.name}
                          {b.isHeadquarters ? <Badge tone="success">Head office</Badge> : null}
                        </p>
                        <p className="text-muted-foreground">
                          {place(b.location) || 'Location not given'}
                        </p>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            ) : null}
            <div className="px-1">
              <ReportButton
                targetType="organization"
                targetId={org.id}
                label="Report this organization"
              />
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}

function place(l: PublicOrganization['branches'][number]['location']): string {
  return [l.municipality, l.district, l.countryCode ? countryName(l.countryCode) : null]
    .filter(Boolean)
    .join(', ');
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex justify-between gap-3 border-b border-border/60 pb-2 last:border-0 last:pb-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">{value}</dd>
    </div>
  );
}
