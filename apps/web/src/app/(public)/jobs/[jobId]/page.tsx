import { missingOrOffline } from '@/components/missing-or-offline';
import { LABELS } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { CompanyMark } from '@/components/job-card';
import { JobMapStatic } from '@/components/map/job-map-static';
import { SiteHeader } from '@/components/site-header';
import { VerificationBadge } from '@/components/verification-badge';
import { areaName, formatSalary, remoteArea } from '@/lib/types';
import { breadcrumbJsonLd, jobPostingJsonLd, jsonLdString, summary } from '@/lib/seo';
import { SaveJobButton } from '@/components/save-job-button';
import { ReportButton } from '@/components/report-button';
import { formatFieldValue } from '@/lib/field-format';
import { ApplyCard } from './apply-card';
import { loadPublicJob } from './load';
import { ExternalApplyCard } from './external-apply-card';
import { MatchCard } from './match-card';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ jobId: string }>;
}): Promise<Metadata> {
  const job = await loadPublicJob((await params).jobId);
  if (!job) return { title: 'Job not found', robots: { index: false } };
  const place = job.branch?.location?.municipality ?? job.branch?.location?.district;
  const title = `${job.title} at ${job.organization.name}${place ? `, ${place}` : ''}`;
  const description = summary(job.description);
  const url = `/jobs/${job.id}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    // The original belongs in search results, not our copy.
    ...(job.external ? { robots: { index: false, follow: true } } : {}),
    openGraph: { type: 'website', url, title, description },
    twitter: { card: 'summary_large_image', title, description },
  };
}

export default async function JobPage({ params }: { params: Promise<{ jobId: string }> }) {
  const job = await loadPublicJob((await params).jobId);
  if (!job) return missingOrOffline();
  const salary = formatSalary(job.salaryMin, job.salaryMax, job.currency);
  const place =
    job.workMode === 'remote'
      ? remoteArea(job)
      : job.branch
        ? job.external
          ? areaName(job.branch.location)
          : `${job.branch.name}, ${areaName(job.branch.location)}`
        : null;

  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="jobs" />
      {/* Sources do not allow their jobs to be passed on to Google Jobs. */}
      {job.external ? null : (
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: jsonLdString(jobPostingJsonLd(job)) }}
        />
      )}
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: jsonLdString(
            breadcrumbJsonLd([
              ['Jobs', '/jobs'],
              [job.title, `/jobs/${job.id}`],
            ]),
          ),
        }}
      />
      <main className="mx-auto grid w-full max-w-6xl flex-1 gap-8 px-4 py-8 sm:px-6 lg:grid-cols-[1fr_22rem]">
        <article className="space-y-5">
          <Link href="/jobs" className="text-sm text-muted-foreground hover:text-primary">
            ← Jobs near you
          </Link>
          <header className="nf-hero relative overflow-hidden rounded-3xl p-6 shadow-xl shadow-primary/15 sm:p-8">
            <div aria-hidden className="nf-hero-grid pointer-events-none absolute inset-0" />
            <div className="relative flex items-start gap-4">
              <CompanyMark
                name={job.organization.name}
                className="size-16 text-lg ring-4 ring-white/15"
              />
              <div className="min-w-0">
                <p className="text-xs font-semibold tracking-[0.18em] text-violet-200 uppercase">
                  {job.category?.name ?? 'Job'}
                </p>
                <h1 className="mt-1 text-2xl font-bold tracking-tight sm:text-4xl">{job.title}</h1>
                <p className="mt-2 flex flex-wrap items-center gap-2">
                  {job.external ? (
                    <span className="font-medium text-white">{job.organization.name}</span>
                  ) : (
                    <Link
                      href={`/companies/${job.organization.slug}` as Route}
                      className="font-medium text-white hover:underline"
                    >
                      {job.organization.name}
                    </Link>
                  )}
                  {job.organization.verification === 'verified' ? (
                    <VerificationBadge status="verified" />
                  ) : null}
                </p>
                {place ? (
                  <p className="mt-1 text-sm text-white/75">
                    <span aria-hidden>📍</span> {place}
                  </p>
                ) : null}
              </div>
            </div>
            <dl className="relative mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[
                ['Salary', salary ?? 'Not shown'],
                [
                  'Job type',
                  LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType],
                ],
                ['Work mode', LABELS.workMode[job.workMode as keyof typeof LABELS.workMode]],
                ['Openings', String(job.openings)],
              ].map(([k, v]) => (
                <div key={k} className="nf-glass rounded-xl px-3 py-2.5">
                  <dt className="text-xs text-white/65">{k}</dt>
                  <dd className="mt-0.5 text-sm font-semibold">{v}</dd>
                </div>
              ))}
            </dl>
          </header>
          <section className="nf-card p-6">
            <h2 className="font-semibold">About the job</h2>
            <p className="mt-3 leading-7 whitespace-pre-line">{job.description}</p>
          </section>
          {job.requiredSkills.length ||
          job.preferredSkills.length ||
          job.minExperienceYears ||
          job.educationLevel ? (
            <section className="nf-card p-6">
              <h2 className="font-semibold">What they are looking for</h2>
              {job.requiredSkills.length ? (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground">Skills</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {job.requiredSkills.map((s) => (
                      <span
                        key={s.name}
                        className="rounded-full bg-primary-soft px-3 py-1 text-sm text-primary"
                      >
                        {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
              {job.preferredSkills.length ? (
                <div className="mt-3">
                  <p className="text-xs font-medium text-muted-foreground">Nice to have</p>
                  <div className="mt-1.5 flex flex-wrap gap-2">
                    {job.preferredSkills.map((s) => (
                      <span key={s.name} className="rounded-full bg-muted px-3 py-1 text-sm">
                        {s.name}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}
              <ul className="mt-3 space-y-1 text-sm">
                {job.minExperienceYears ? (
                  <li>
                    <span aria-hidden>💼</span> {job.minExperienceYears}+ years of experience
                  </li>
                ) : null}
                {job.educationLevel ? (
                  <li>
                    <span aria-hidden>🎓</span>{' '}
                    {
                      LABELS.educationLevel[
                        job.educationLevel as keyof typeof LABELS.educationLevel
                      ]
                    }{' '}
                    or higher
                  </li>
                ) : null}
              </ul>
            </section>
          ) : null}
          {job.benefits.length ? (
            <section className="nf-card p-6">
              <h2 className="font-semibold">Benefits</h2>
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {job.benefits.map((b) => (
                  <li key={b} className="flex gap-2 text-sm">
                    <span aria-hidden className="text-success">
                      ✓
                    </span>
                    {b}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
          {job.details?.length ? (
            <section className="nf-card p-6">
              <h2 className="font-semibold">More details</h2>
              <dl className="mt-3 grid gap-x-6 gap-y-3 sm:grid-cols-2">
                {job.details.map((d) => (
                  <div key={d.key}>
                    <dt className="text-xs font-medium text-muted-foreground">{d.label}</dt>
                    <dd className="mt-0.5 text-sm whitespace-pre-line">
                      {formatFieldValue(d.type, d.value)}
                    </dd>
                  </div>
                ))}
              </dl>
            </section>
          ) : null}
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="text-sm text-muted-foreground">
              Posted {new Date(job.publishedAt!).toLocaleDateString('en-GB')}
              {job.external
                ? null
                : ` · closes ${new Date(job.expiresAt!).toLocaleDateString('en-GB')}`}
            </p>
            <ReportButton targetType="job" targetId={job.id} label="Report this job" />
          </div>
        </article>
        <aside id="apply" className="space-y-4 lg:sticky lg:top-6 lg:self-start">
          {job.external ? (
            <ExternalApplyCard external={job.external} />
          ) : (
            <ApplyCard
              jobId={job.id}
              organizationName={job.organization.name}
              questions={job.screeningQuestions}
            />
          )}
          <SaveJobButton jobId={job.id} variant="button" className="w-full [&>button]:w-full" />
          <MatchCard jobId={job.id} />
          {job.workplace ? (
            <JobMapStatic point={job.workplace} title={job.organization.name} />
          ) : null}
        </aside>
      </main>
      {/* On phones the apply card sits below the description; keep a way to it in reach. */}
      <div className="sticky bottom-0 border-t border-border bg-surface/95 p-3 backdrop-blur lg:hidden">
        <a href="#apply" className={`${buttonVariants()} w-full`}>
          Apply for this job
        </a>
      </div>
    </div>
  );
}
