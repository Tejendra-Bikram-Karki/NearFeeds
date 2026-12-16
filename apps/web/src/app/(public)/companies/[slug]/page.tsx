import { countryName, LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { JobCardView } from '@/components/job-card';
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

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLdString(jsonLd) }}
      />
      <main className="mx-auto w-full max-w-5xl flex-1 space-y-8 px-4 py-10 sm:px-6">
        <div>
          <div className="flex flex-wrap items-center gap-3">
            <h1 className="text-3xl font-semibold tracking-tight">{org.name}</h1>
            {org.verification === 'verified' ? <VerificationBadge status="verified" /> : null}
          </div>
          <p className="mt-2 text-muted-foreground">{facts.join(' · ')}</p>
          {org.website ? (
            <a
              href={org.website}
              rel="nofollow noopener"
              target="_blank"
              className="mt-2 inline-block text-sm underline"
            >
              {org.website.replace(/^https?:\/\//, '')}
            </a>
          ) : null}
          <div className="mt-3">
            <ReportButton
              targetType="organization"
              targetId={org.id}
              label="Report this organization"
            />
          </div>
        </div>
        {org.description ? (
          <section>
            <h2 className="font-semibold">About</h2>
            <p className="mt-2 whitespace-pre-line">{org.description}</p>
          </section>
        ) : null}
        {org.branches.length ? (
          <section>
            <h2 className="font-semibold">Locations</h2>
            <ul className="mt-3 grid gap-3 sm:grid-cols-2">
              {org.branches.map((b) => (
                <li key={b.id} className="rounded-lg border border-border bg-surface p-4 text-sm">
                  <p className="flex items-center gap-2 font-medium">
                    {b.name}
                    {b.isHeadquarters ? <Badge tone="success">Head office</Badge> : null}
                  </p>
                  <p className="text-muted-foreground">
                    {[
                      b.location.municipality,
                      b.location.district,
                      b.location.countryCode ? countryName(b.location.countryCode) : null,
                    ]
                      .filter(Boolean)
                      .join(', ') || 'Location not given'}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <section>
          <h2 className="font-semibold">Open jobs</h2>
          {jobs.length ? (
            <ul className="mt-3 space-y-3">
              {jobs.map((job) => (
                <li key={job.id}>
                  <JobCardView job={job} />
                </li>
              ))}
            </ul>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">No open jobs right now.</p>
          )}
        </section>
        {listings.length ? (
          <section>
            <h2 className="font-semibold">Places, offers and trips</h2>
            <ul className="mt-3 grid gap-4 sm:grid-cols-2">
              {listings.map((l) => (
                <li key={l.id}>
                  <ListingCardView listing={l} />
                </li>
              ))}
            </ul>
          </section>
        ) : null}
      </main>
      <SiteFooter />
    </div>
  );
}
