import { COMPLETENESS_WEIGHTS, type CompletenessItem } from '@nearfeeds/constants';

export interface CompletenessInput {
  headline: string | null;
  summary: string | null;
  locationId: string | null;
  experiences: number;
  educations: number;
  skills: number;
  languages: number;
  employmentTypes: string[];
  expectedSalaryMin: number | null;
  expectedSalaryMax: number | null;
  resumeDocumentId: string | null;
}

/** Weighted completeness (0 to 100) and the items still missing, in weight order. */
export function profileCompleteness(p: CompletenessInput): {
  percent: number;
  missing: CompletenessItem[];
} {
  const done: Record<CompletenessItem, boolean> = {
    headline: Boolean(p.headline),
    summary: Boolean(p.summary && p.summary.length >= 50),
    location: Boolean(p.locationId),
    experience: p.experiences > 0,
    education: p.educations > 0,
    skills: p.skills >= 3,
    languages: p.languages > 0,
    preferences:
      p.employmentTypes.length > 0 &&
      (p.expectedSalaryMin !== null || p.expectedSalaryMax !== null),
    resume: Boolean(p.resumeDocumentId),
  };
  const items = Object.keys(COMPLETENESS_WEIGHTS) as CompletenessItem[];
  const percent = items.reduce(
    (sum, item) => sum + (done[item] ? COMPLETENESS_WEIGHTS[item] : 0),
    0,
  );
  const missing = items
    .filter((item) => !done[item])
    .sort((a, b) => COMPLETENESS_WEIGHTS[b] - COMPLETENESS_WEIGHTS[a]);
  return { percent, missing };
}
