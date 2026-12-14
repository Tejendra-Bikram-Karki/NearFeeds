'use client';

import {
  EMPLOYER_APPLICATION_STATUS_LABELS,
  LABELS,
  ORGANIZATION_PERMISSIONS as O,
} from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ApplicationStatusBadge } from '../../../../../../components/application-status';
import { ApiError, api } from '../../../../../../lib/api-client';
import {
  type OrgApplicationDetail,
  experienceLabel,
  formatSalary,
} from '../../../../../../lib/types';
import { useOrg } from '../../org-shell';

type Move = 'reviewing' | 'shortlisted' | 'rejected' | 'hired';

const ACTIONS: { status: Move; label: string; primary?: boolean }[] = [
  { status: 'shortlisted', label: 'Shortlist', primary: true },
  { status: 'hired', label: 'Mark as hired' },
  { status: 'reviewing', label: 'Back to reviewing' },
  { status: 'rejected', label: 'Not selected' },
];

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB');
const month = (iso: string) =>
  new Date(iso).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });

function eventText(e: OrgApplicationDetail['events'][number]): string {
  const to = e.toStatus
    ? EMPLOYER_APPLICATION_STATUS_LABELS[
        e.toStatus as keyof typeof EMPLOYER_APPLICATION_STATUS_LABELS
      ]
    : '';
  switch (e.type) {
    case 'submitted':
      return 'Applied';
    case 'resubmitted':
      return 'Applied again';
    case 'withdrawn':
      return 'Withdrew the application';
    case 'viewed':
      return `Opened by ${e.actorName ?? 'your team'}`;
    default:
      return `${e.actorName ?? 'Your team'} moved it to ${to}`;
  }
}

/** One applicant: what they sent, how to reach them, and the next step. */
export function ApplicantView({ applicationId }: { applicationId: string }) {
  const { org, can, readOnly } = useOrg();
  const [app, setApp] = useState<OrgApplicationDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api<{ data: OrgApplicationDetail }>(`/orgs/${org.id}/applications/${applicationId}`).then(
      (res) => setApp(res.data),
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not load.'),
    );
  }, [org.id, applicationId]);

  const move = async (status: Move) => {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: OrgApplicationDetail }>(
        `/orgs/${org.id}/applications/${applicationId}/move`,
        { body: { status } },
      );
      setApp(res.data);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setBusy(false);
    }
  };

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
  const canMove = can(O.APPLICATIONS_MANAGE) && !readOnly && !withdrawn;
  const salary = formatSalary(p.expectedSalaryMin ?? null, p.expectedSalaryMax ?? null);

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
              <div>
                <h2 className="text-xl font-semibold">{p.fullName ?? 'Candidate'}</h2>
                <p className="text-sm">{p.headline}</p>
                <p className="mt-1 text-sm text-muted-foreground">
                  {[p.area, experienceLabel(p.totalExperienceMonths ?? 0)]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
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
            {app.coverNote ? (
              <div className="mt-4 rounded-lg bg-muted p-4">
                <p className="text-xs font-medium text-muted-foreground">Their note</p>
                <p className="mt-1 whitespace-pre-line text-sm">{app.coverNote}</p>
              </div>
            ) : null}
            {p.summary ? <p className="mt-4 text-sm whitespace-pre-line">{p.summary}</p> : null}
          </Card>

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
        </div>

        <aside className="space-y-5">
          <Card title="Next step">
            {withdrawn ? (
              <p className="text-sm text-muted-foreground">
                The candidate withdrew this application on {day(app.withdrawnAt!)}. Their contact
                details and resume are no longer shared.
              </p>
            ) : canMove ? (
              <div className="flex flex-col gap-2">
                {ACTIONS.filter((a) => a.status !== app.status).map((a) => (
                  <Button
                    key={a.status}
                    variant={a.primary ? 'primary' : 'outline'}
                    disabled={busy}
                    onClick={() => void move(a.status)}
                  >
                    {a.label}
                  </Button>
                ))}
                <p className="text-xs text-muted-foreground">The candidate sees the new status.</p>
              </div>
            ) : (
              <p className="text-sm text-muted-foreground">
                You can view this application but not change its status.
              </p>
            )}
          </Card>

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

          <Card title="History">
            <ol className="space-y-2 text-sm">
              {app.events.map((e, i) => (
                <li key={i} className="flex justify-between gap-2">
                  <span>{eventText(e)}</span>
                  <span className="shrink-0 text-muted-foreground">{day(e.createdAt)}</span>
                </li>
              ))}
            </ol>
            {p.snapshotAt ? (
              <p className="mt-3 text-xs text-muted-foreground">
                Profile as it was on {day(p.snapshotAt)}.
              </p>
            ) : null}
          </Card>
        </aside>
      </div>
    </div>
  );
}
