'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import {
  ApplicationStatusBadge,
  PipelineTracker,
  furthestStep,
} from '../../../../../../components/application-status';
import { ApiError, api } from '../../../../../../lib/api-client';
import { AiReviewCard } from './ai-review-card';
import {
  type Assignee,
  type OrgApplicationDetail,
  experienceLabel,
  formatSalary,
  initials,
} from '../../../../../../lib/types';
import { useApi } from '../../../../../../lib/use-api';
import { useOrg } from '../../org-shell';
import { Activity } from './activity';
import { type Act, InterviewCard, OwnerCard, StageCard } from './pipeline-cards';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB');
const month = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

/** One applicant: what they sent, how to reach them, and the next step. */
export function ApplicantView({ applicationId }: { applicationId: string }) {
  const { org, readOnly } = useOrg();
  const [app, setApp] = useState<OrgApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const people = useApi<Assignee[]>(`/orgs/${org.id}/applications/assignees`);

  useEffect(() => {
    api<{ data: OrgApplicationDetail }>(`/orgs/${org.id}/applications/${applicationId}`).then(
      (res) => setApp(res.data),
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not load.'),
    );
  }, [org.id, applicationId]);

  const act: Act = useCallback(
    async (path, body) => {
      try {
        const res = await api<{ data: OrgApplicationDetail }>(
          `/orgs/${org.id}/applications/${applicationId}/${path}`,
          { body },
        );
        setApp(res.data);
        return null;
      } catch (e) {
        if (e instanceof ApiError) {
          return e.fieldErrors.length ? e.fieldErrors.map((f) => f.message).join(' ') : e.message;
        }
        return 'Could not save. Please try again.';
      }
    },
    [org.id, applicationId],
  );

  const openResume = async () => {
    try {
      const res = await api<{ data: { url: string } }>(
        `/orgs/${org.id}/applications/${applicationId}/resume`,
      );
      window.open(res.data.url, '_blank', 'noopener');
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not open the resume.');
    }
  };

  if (!app) {
    return error ? (
      <Alert tone="danger">{error}</Alert>
    ) : (
      <p className="text-sm text-muted-foreground">Loading...</p>
    );
  }
  const p = app.profile;
  const withdrawn = app.status === 'withdrawn';
  const editable = !readOnly && !withdrawn;
  const salary = formatSalary(
    p.expectedSalaryMin ?? null,
    p.expectedSalaryMax ?? null,
    // Applications sent before currencies were stored were all in NPR.
    p.salaryCurrency ?? 'NPR',
  );

  return (
    <div className="space-y-5">
      <Link
        href={`/employer/${org.id}/applicants?jobId=${app.job.id}` as Route}
        className="text-sm text-muted-foreground hover:underline"
      >
        ← Applicants for {app.job.title}
      </Link>
      {error ? <Alert tone="danger">{error}</Alert> : null}

      <div className="grid gap-5 lg:grid-cols-[1fr_20rem]">
        <div className="space-y-5">
          <Card>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-4">
                <span
                  aria-hidden
                  className="flex size-14 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-primary to-primary-hover text-lg font-semibold text-primary-foreground shadow-sm"
                >
                  {initials(p.fullName ?? 'Candidate')}
                </span>
                <div>
                  <h2 className="text-xl font-semibold">{p.fullName ?? 'Candidate'}</h2>
                  <p className="text-sm">{p.headline}</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {[p.area, experienceLabel(p.totalExperienceMonths ?? 0)]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                </div>
              </div>
              <div className="text-right">
                <ApplicationStatusBadge status={app.status} employer />
                {app.matchScore !== null ? (
                  <p className="mt-2 text-2xl font-semibold text-primary">{app.matchScore}%</p>
                ) : null}
                {app.matchScore !== null ? (
                  <p className="text-xs text-muted-foreground">match for this job</p>
                ) : null}
              </div>
            </div>
            <div className="mt-5">
              <PipelineTracker status={app.status} reached={furthestStep(app.events)} employer />
            </div>
            {app.coverNote ? (
              <div className="mt-4 rounded-lg bg-muted p-4">
                <p className="text-xs font-medium text-muted-foreground">Their note</p>
                <p className="mt-1 whitespace-pre-line text-sm">{app.coverNote}</p>
              </div>
            ) : null}
            {p.summary ? <p className="mt-4 text-sm whitespace-pre-line">{p.summary}</p> : null}
          </Card>

          <AiReviewCard
            orgId={org.id}
            applicationId={app.id}
            review={app.aiReview}
            available={app.aiAvailable}
            enabled={app.aiEnabled}
            onReviewed={(aiReview) => setApp({ ...app, aiReview })}
          />

          {app.screeningAnswers.length ? (
            <Card title="Screening answers">
              <p
                className={`mb-3 text-sm font-medium ${
                  app.screeningPassed ? 'text-success' : 'text-warning'
                }`}
              >
                {app.screeningPassed
                  ? '✓ Meets every must-have'
                  : '! Misses at least one must-have'}
              </p>
              <dl className="divide-y divide-border">
                {app.screeningAnswers.map((a) => (
                  <div key={a.id} className="flex items-start justify-between gap-4 py-2.5">
                    <dt className="min-w-0 text-sm">
                      {a.prompt}
                      {a.mustHave ? (
                        <span className="ml-2 rounded-full bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
                          Must-have
                          {a.kind === 'yes_no' ? `: ${a.ideal === 'no' ? 'No' : 'Yes'}` : ''}
                          {a.kind === 'number' && a.min !== undefined ? `: ${a.min}+` : ''}
                        </span>
                      ) : null}
                    </dt>
                    <dd
                      className={`shrink-0 text-right text-sm font-medium ${
                        a.meets === false ? 'text-warning' : a.meets ? 'text-success' : ''
                      }`}
                    >
                      {typeof a.answer === 'boolean' ? (a.answer ? 'Yes' : 'No') : String(a.answer)}
                      {a.meets === true ? ' ✓' : a.meets === false ? ' ✗' : ''}
                    </dd>
                  </div>
                ))}
              </dl>
            </Card>
          ) : null}

          {p.experiences?.length ? (
            <Card title="Work history">
              <ol className="space-y-4">
                {p.experiences.map((e) => (
                  <li key={e.id} className="text-sm">
                    <p className="font-medium">
                      {e.title} · {e.companyName}
                    </p>
                    <p className="text-muted-foreground">
                      {month(e.startDate)} – {e.endDate ? month(e.endDate) : 'now'}
                    </p>
                    {e.description ? <p className="mt-1">{e.description}</p> : null}
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          {p.educations?.length ? (
            <Card title="Education">
              <ul className="space-y-2 text-sm">
                {p.educations.map((e) => (
                  <li key={e.id}>
                    <span className="font-medium">
                      {LABELS.educationLevel[e.level as keyof typeof LABELS.educationLevel] ??
                        e.level}
                    </span>
                    {e.fieldOfStudy ? `, ${e.fieldOfStudy}` : ''} · {e.institution}
                    {e.endYear ? ` (${e.endYear})` : ''}
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}

          {p.skills?.length || p.languages?.length ? (
            <Card title="Skills and languages">
              <div className="flex flex-wrap gap-2">
                {p.skills?.map((s) => (
                  <span key={s.name} className="rounded-full bg-muted px-3 py-1 text-sm">
                    {s.name}
                    {s.years ? ` · ${s.years} yr` : ''}
                  </span>
                ))}
              </div>
              {p.languages?.length ? (
                <p className="mt-3 text-sm text-muted-foreground">
                  Speaks {p.languages.map((l) => l.name).join(', ')}
                </p>
              ) : null}
            </Card>
          ) : null}
          <Activity app={app} act={act} />
        </div>

        <aside className="space-y-5">
          {withdrawn ? (
            <Alert tone="info">
              The candidate withdrew this application on {day(app.withdrawnAt!)}. Their contact
              details and resume are no longer shared.
            </Alert>
          ) : null}
          {editable && app.can.move ? <StageCard app={app} act={act} /> : null}
          {editable ? <OwnerCard app={app} people={people.data} act={act} /> : null}
          {editable || app.interviews.length ? (
            <InterviewCard
              app={editable ? app : { ...app, can: { ...app.can, schedule: false } }}
              people={people.data}
              act={act}
            />
          ) : null}

          {p.contact ? (
            <Card title="Contact">
              <ul className="space-y-1 text-sm">
                {p.contact.email ? (
                  <li>
                    <a href={`mailto:${p.contact.email}`} className="text-primary hover:underline">
                      {p.contact.email}
                    </a>
                  </li>
                ) : null}
                {p.contact.phone ? (
                  <li>
                    <a href={`tel:${p.contact.phone}`} className="text-primary hover:underline">
                      {p.contact.phone}
                    </a>
                  </li>
                ) : null}
              </ul>
              <p className="mt-2 text-xs text-muted-foreground">
                Shared because they applied. Use it only for this job.
              </p>
            </Card>
          ) : null}

          <Card title="Resume">
            {app.resume ? (
              <Button variant="outline" className="w-full" onClick={() => void openResume()}>
                Open {app.resume.fileName}
              </Button>
            ) : (
              <p className="text-sm text-muted-foreground">No resume was sent.</p>
            )}
          </Card>

          <Card title="Preferences">
            <dl className="space-y-1 text-sm">
              {p.availability ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Can start</dt>
                  <dd>
                    {LABELS.availability[p.availability as keyof typeof LABELS.availability] ??
                      p.availability}
                  </dd>
                </div>
              ) : null}
              {salary ? (
                <div className="flex justify-between gap-2">
                  <dt className="text-muted-foreground">Expects</dt>
                  <dd>{salary}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {p.snapshotAt ? (
            <p className="text-xs text-muted-foreground">
              Profile as it was on {day(p.snapshotAt)}.
            </p>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
