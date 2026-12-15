'use client';

import { formatMoney, LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Card, buttonVariants } from '@nearfeeds/ui';
import Link from 'next/link';
import { useApi } from '../../../../lib/use-api';

interface Preview {
  fullName: string;
  headline: string | null;
  summary: string | null;
  area: string | null;
  availability: keyof typeof LABELS.availability;
  employmentTypes: (keyof typeof LABELS.employmentType)[];
  workModes: (keyof typeof LABELS.workMode)[];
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
  hasResume: boolean;
  contact: { email: string | null; phone: string | null } | null;
  contactNote: string | null;
}

export function ProfilePreview() {
  const { data: p, error } = useApi<Preview>('/candidates/me/preview');
  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (!p) return <p className="text-sm text-muted-foreground">Loading...</p>;

  const years = Math.floor(p.totalExperienceMonths / 12);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          This is what an employer sees when your profile comes up. Your exact location is never
          shown.
        </p>
        <Link href="/profile" className={buttonVariants({ variant: 'outline', size: 'sm' })}>
          Back to editing
        </Link>
      </div>

      <Card>
        <h1 className="text-2xl font-semibold tracking-tight">{p.fullName}</h1>
        {p.headline ? <p className="mt-1 text-lg">{p.headline}</p> : null}
        <p className="mt-2 text-sm text-muted-foreground">
          {[
            p.area ?? 'Area not set',
            years ? `${years}+ years experience` : null,
            LABELS.availability[p.availability],
          ]
            .filter(Boolean)
            .join(' · ')}
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          {p.employmentTypes.map((t) => (
            <Badge key={t}>{LABELS.employmentType[t]}</Badge>
          ))}
          {p.workModes.map((m) => (
            <Badge key={m}>{LABELS.workMode[m]}</Badge>
          ))}
        </div>
        {p.expectedSalaryMin || p.expectedSalaryMax ? (
          <p className="mt-3 text-sm">
            Expects{' '}
            {[p.expectedSalaryMin, p.expectedSalaryMax]
              .filter((v): v is number => v !== null)
              .map((n) => formatMoney(n, p.salaryCurrency))
              .join(' to ')}{' '}
            a month
          </p>
        ) : null}
        {p.summary ? <p className="mt-4 whitespace-pre-line text-sm">{p.summary}</p> : null}
        <p className="mt-4 text-sm text-muted-foreground">
          {p.contact
            ? [p.contact.email, p.contact.phone].filter(Boolean).join(' · ')
            : p.contactNote}
        </p>
      </Card>

      {p.experiences.length ? (
        <Card title="Experience">
          <ul className="space-y-3 text-sm">
            {p.experiences.map((e) => (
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

      {p.educations.length ? (
        <Card title="Education">
          <ul className="space-y-3 text-sm">
            {p.educations.map((e) => (
              <li key={e.id}>
                <span className="font-medium">{LABELS.educationLevel[e.level]}</span>
                {e.fieldOfStudy ? `, ${e.fieldOfStudy}` : ''}
                <span className="block text-muted-foreground">
                  {e.institution}
                  {e.endYear ? ` · ${e.endYear}` : ''}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}

      {p.skills.length || p.languages.length ? (
        <Card title="Skills and languages">
          <div className="flex flex-wrap gap-2">
            {p.skills.map((s) => (
              <Badge key={s.id}>
                {s.name}
                {s.years ? ` · ${s.years} yr` : ''}
              </Badge>
            ))}
          </div>
          {p.languages.length ? (
            <p className="mt-3 text-sm text-muted-foreground">
              {p.languages
                .map((l) => `${l.name} (${LABELS.proficiency[l.proficiency].toLowerCase()})`)
                .join(', ')}
            </p>
          ) : null}
        </Card>
      ) : null}

      <p className="text-sm text-muted-foreground">
        {p.hasResume
          ? 'Resume attached. Employers can open it only after you apply.'
          : 'No resume attached.'}
      </p>
    </div>
  );
}
