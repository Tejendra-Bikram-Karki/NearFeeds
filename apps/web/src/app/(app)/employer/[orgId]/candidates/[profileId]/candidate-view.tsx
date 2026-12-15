'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { formatSalary } from '../../../../../../lib/types';
import { useApi } from '../../../../../../lib/use-api';
import { useOrg } from '../../org-shell';

interface Candidate {
  id: string;
  fullName: string;
  headline: string | null;
  summary: string | null;
  area: string | null;
  availability: keyof typeof LABELS.availability;
  employmentTypes: (keyof typeof LABELS.employmentType)[];
  expectedSalaryMin: number | null;
  expectedSalaryMax: number | null;
  salaryCurrency: string;
  totalExperienceMonths: number;
  experiences: {
    id: string;
    title: string;
    companyName: string;
    startDate: string;
    endDate: string | null;
    description: string | null;
  }[];
  educations: {
    id: string;
    level: keyof typeof LABELS.educationLevel;
    institution: string;
    fieldOfStudy: string | null;
    endYear: number | null;
  }[];
  skills: { id: string; name: string; years: number | null }[];
  languages: { code: string; name: string; proficiency: keyof typeof LABELS.proficiency }[];
  contactNote: string;
}

export function CandidateView() {
  const { org } = useOrg();
  const { profileId } = useParams<{ profileId: string }>();
  const { data: c, error } = useApi<Candidate>(`/orgs/${org.id}/candidates/${profileId}`);
  if (error)
    return (
      <Alert tone="danger">
        {error.status === 404 ? 'This candidate is no longer available.' : error.message}
      </Alert>
    );
  if (!c) return <p className="text-sm text-muted-foreground">Loading...</p>;
  const salary = formatSalary(c.expectedSalaryMin, c.expectedSalaryMax, c.salaryCurrency);

  return (
    <div className="space-y-6">
      <Link
        href={`/employer/${org.id}/candidates` as Route}
        className="text-sm text-muted-foreground hover:underline"
      >
        Back to search
      </Link>
      <Card>
        <h2 className="text-xl font-semibold">{c.fullName}</h2>
        {c.headline ? <p className="mt-1">{c.headline}</p> : null}
        <p className="mt-2 text-sm text-muted-foreground">
          {[c.area, LABELS.availability[c.availability], salary ? `expects ${salary}` : null]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {c.employmentTypes.map((t) => (
            <Badge key={t}>{LABELS.employmentType[t]}</Badge>
          ))}
        </div>
        {c.summary ? <p className="mt-4 whitespace-pre-line text-sm">{c.summary}</p> : null}
        <p className="mt-4 text-sm text-muted-foreground">{c.contactNote}</p>
      </Card>
      {c.experiences.length ? (
        <Card title="Experience">
          <ul className="space-y-3 text-sm">
            {c.experiences.map((e) => (
              <li key={e.id}>
                <span className="font-medium">{e.title}</span>, {e.companyName}
                <span className="block text-muted-foreground">
                  {e.startDate.slice(0, 7)} to {e.endDate ? e.endDate.slice(0, 7) : 'present'}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {c.educations.length ? (
        <Card title="Education">
          <ul className="space-y-2 text-sm">
            {c.educations.map((e) => (
              <li key={e.id}>
                {LABELS.educationLevel[e.level]}
                {e.fieldOfStudy ? `, ${e.fieldOfStudy}` : ''} · {e.institution}
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      {c.skills.length ? (
        <Card title="Skills and languages">
          <div className="flex flex-wrap gap-2">
            {c.skills.map((s) => (
              <Badge key={s.id}>
                {s.name}
                {s.years ? ` · ${s.years} yr` : ''}
              </Badge>
            ))}
          </div>
          {c.languages.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {c.languages
                .map((l) => `${l.name} (${LABELS.proficiency[l.proficiency].toLowerCase()})`)
                .join(', ')}
            </p>
          ) : null}
        </Card>
      ) : null}
    </div>
  );
}
