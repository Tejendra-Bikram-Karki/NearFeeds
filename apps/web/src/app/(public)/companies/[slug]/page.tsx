import { LABELS } from '@nearfeeds/constants';
import { Badge, buttonVariants } from '@nearfeeds/ui';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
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
    location: { municipality: string | null; district: string | null; province: string | null };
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

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const org = await load((await params).slug);
  if (!org) return { title: 'Company not found' };
  return {
    title: org.name,
    description: org.description?.slice(0, 160) ?? `${org.name} on NearFeeds`,
  };
}

export default async function CompanyPage({ params }: { params: Promise<{ slug: string }> }) {
  const org = await load((await params).slug);
  if (!org) notFound();

  const facts = [
    LABELS.organizationType[org.type],
    org.industry,
    org.size ? LABELS.companySize[org.size] : null,
    org.foundedYear ? `Founded ${org.foundedYear}` : null,
  ].filter(Boolean);

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="border-b border-border bg-surface">
        <div className="mx-auto flex h-16 max-w-5xl items-center justify-between px-4 sm:px-6">
          <Link href="/" className="text-lg font-semibold tracking-tight">
            Near<span className="text-primary">Feeds</span>
          </Link>
          <Link href="/login" className={buttonVariants({ variant: 'ghost', size: 'sm' })}>
            Log in
          </Link>
        </div>
      </header>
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
                    {[b.location.municipality, b.location.district].filter(Boolean).join(', ') ||
                      'Nepal'}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ) : null}
        <p className="text-sm text-muted-foreground">
          Open jobs at {org.name} will appear here once job posting launches.
        </p>
      </main>
    </div>
  );
}
