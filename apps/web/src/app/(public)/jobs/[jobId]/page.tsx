import { LABELS } from '@nearfeeds/constants';
import { Badge } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { cache } from 'react';
import { JobMapStatic } from '@/components/map/job-map-static';
import { SiteHeader } from '@/components/site-header';
import { VerificationBadge } from '@/components/verification-badge';
import { areaName, formatSalary, type PublicJob } from '@/lib/types';
import { ApplyCard } from './apply-card';
import { MatchCard } from './match-card';

const load = cache(async (id: string): Promise<PublicJob | null> => {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const base = (process.env['API_INTERNAL_URL'] ?? 'http://localhost:4000/api/v1').replace(
    /\/$/,
    '',
  );
  const res = await fetch(`${base}/jobs/${id}`, {
    headers: { accept: 'application/json' },
    cache: 'no-store',
  }).catch(() => null);
  if (!res?.ok) return null;
  return ((await res.json()) as { data: PublicJob }).data;
});

export async function generateMetadata({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<Metadata> {
  const job = await load((await params).jobId);
  if (!job) return { title: 'Job not found' };
  return {
    title: `${job.title} at ${job.organization.name}`,
    description: job.description.slice(0, 160),
  };
}

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const job = await load((await params).jobId);
  if (!job) notFound();
  const salary = formatSalary(job.salaryMin, job.salaryMax);
  const place =
    job.workMode === 'remote'
      ? [job.remoteDistrict, job.remoteProvince].filter(Boolean).join(', ') || 'Anywhere in Nepal'
      : job.branch
        ? `${job.branch.name}, ${areaName(job.branch.location)}`
        : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <article className="space-y-6">
          <div>
            <Link href="/jobs" className="text-sm text-muted-foreground hover:underline">
              Jobs near you
            </Link>
            <h1 className="mt-1 text-3xl font-semibold tracking-tight">{job.title}</h1>
            <p className="mt-2 flex flex-wrap items-center gap-2">
              <Link
                href={`/companies/${job.organization.slug}` as Route}
                className="font-medium hover:underline"
              >
                {job.organization.name}
              </Link>
              {job.organization.verification === 'verified' ? (
                <VerificationBadge status="verified" />
              ) : null}
            </p>
            {place ? <p className="mt-1 text-muted-foreground">{place}</p> : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Badge>
              {LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType]}
            </Badge>
            <Badge>{LABELS.workMode[job.workMode as keyof typeof LABELS.workMode]}</Badge>
            {job.category ? <Badge>{job.category.name}</Badge> : null}
            {salary ? <Badge tone="success">{salary}</Badge> : null}
            {job.openings > 1 ? <Badge>{job.openings} openings</Badge> : null}
          </div>
          <section>
            <h2 className="font-semibold">About the job</h2>
            <p className="mt-2 whitespace-pre-line">{job.description}</p>
          </section>
          <section>
            <h2 className="font-semibold">What they are looking for</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {job.requiredSkills.length ? (
                <li>Skills: {job.requiredSkills.map((s) => s.name).join(', ')}</li>
              ) : null}
              {job.preferredSkills.length ? (
                <li>Nice to have: {job.preferredSkills.map((s) => s.name).join(', ')}</li>
              ) : null}
              {job.minExperienceYears ? (
                <li>{job.minExperienceYears}+ years of experience</li>
              ) : null}
              {job.educationLevel ? (
                <li>
                  Education:{' '}
                  {LABELS.educationLevel[job.educationLevel as keyof typeof LABELS.educationLevel]}{' '}
                  or higher
                </li>
              ) : null}
            </ul>
          </section>
          {job.benefits.length ? (
            <section>
              <h2 className="font-semibold">Benefits</h2>
              <p className="mt-2 text-sm">{job.benefits.join(' · ')}</p>
            </section>
          ) : null}
          <p className="text-sm text-muted-foreground">
            Posted {new Date(job.publishedAt!).toLocaleDateString('en-GB')} · closes{' '}
            {new Date(job.expiresAt!).toLocaleDateString('en-GB')}
          </p>
        </article>
        <aside className="space-y-4">
          <ApplyCard jobId={job.id} organizationName={job.organization.name} />
          <MatchCard jobId={job.id} />
          {job.workplace ? (
            <JobMapStatic point={job.workplace} title={job.organization.name} />
          ) : null}
        </aside>
      </main>
    </div>
  );
}
