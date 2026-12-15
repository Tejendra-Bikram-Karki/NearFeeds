import type { ScreeningAnswer } from '../jobs/screening';

/**
 * Builds what is sent to the AI model for an applicant evaluation. The free
 * Gemini tier may use inputs for training and humans may read them, so only
 * an allow-list of non-identifying facts goes out: no names, contact details,
 * company or school names, places, photos, notes, summaries or short-answer
 * text. Every string is also scrubbed of emails, phone numbers and links.
 */

interface SnapshotLike {
  availability?: unknown;
  employmentTypes?: unknown;
  workModes?: unknown;
  expectedSalaryMin?: unknown;
  expectedSalaryMax?: unknown;
  totalExperienceMonths?: unknown;
  experiences?: unknown;
  educations?: unknown;
  skills?: unknown;
  languages?: unknown;
}

export interface JobForReview {
  title: string;
  description: string;
  employmentType: string | null;
  workMode: string | null;
  minExperienceYears: number | null;
  educationLevel: string | null;
  requiredSkills: string[];
  preferredSkills: string[];
}

const EMAIL = /[^\s@]+@[^\s@]+\.[^\s@]+/g;
const LINK = /\b(?:https?:\/\/|www\.)\S+/gi;
// Seven or more digits, allowing spaces, dashes, dots and brackets between them.
const PHONE = /\+?\d[\d\s\-().]{5,}\d/g;

/** Removes contact details from short facts and caps their length. */
export function scrub(value: unknown, max = 120): string {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(EMAIL, '[removed]')
    .replace(LINK, '[removed]')
    .replace(PHONE, (m) => (m.replace(/\D/g, '').length >= 7 ? '[removed]' : m))
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

const arr = (v: unknown): Record<string, unknown>[] =>
  Array.isArray(v)
    ? (v.filter((x) => x && typeof x === 'object') as Record<string, unknown>[])
    : [];
const strings = (v: unknown, max = 60) =>
  Array.isArray(v)
    ? v
        .map((x) => scrub(x, max))
        .filter(Boolean)
        .slice(0, 30)
    : [];
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : null);

function months(start: unknown, end: unknown, now: Date): number | null {
  if (typeof start !== 'string') return null;
  const s = new Date(start);
  const e = typeof end === 'string' ? new Date(end) : now;
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime())) return null;
  return Math.max(
    0,
    (e.getUTCFullYear() - s.getUTCFullYear()) * 12 + e.getUTCMonth() - s.getUTCMonth(),
  );
}

export function anonymisedApplicant(
  snapshot: SnapshotLike,
  screening: ScreeningAnswer[] | null,
  now = new Date(),
) {
  return {
    totalExperienceMonths: num(snapshot.totalExperienceMonths) ?? 0,
    experience: arr(snapshot.experiences)
      .slice(0, 10)
      .map((e) => ({
        role: scrub(e['title'], 80),
        months: months(e['startDate'], e['endDate'], now),
        current: e['endDate'] == null,
      })),
    education: arr(snapshot.educations)
      .slice(0, 5)
      .map((e) => ({ level: scrub(e['level'], 40), field: scrub(e['fieldOfStudy'], 80) || null })),
    skills: arr(snapshot.skills)
      .map((s) => scrub(s['name'], 60))
      .filter(Boolean)
      .slice(0, 30),
    languages: arr(snapshot.languages)
      .map((l) => [scrub(l['name'], 40), scrub(l['proficiency'], 20)].filter(Boolean).join(' - '))
      .filter(Boolean)
      .slice(0, 10),
    availability: scrub(snapshot.availability, 30) || null,
    wants: {
      employmentTypes: strings(snapshot.employmentTypes, 30),
      workModes: strings(snapshot.workModes, 30),
      salaryNprPerMonth: {
        min: num(snapshot.expectedSalaryMin),
        max: num(snapshot.expectedSalaryMax),
      },
    },
    // Short-answer text is free text written by the applicant, so it stays out.
    screening: (screening ?? [])
      .filter((a) => a.kind !== 'text')
      .map((a) => ({
        question: scrub(a.prompt, 200),
        answer: typeof a.answer === 'boolean' ? (a.answer ? 'Yes' : 'No') : scrub(a.answer, 20),
        mustHave: a.mustHave,
        meetsEmployerBar: a.meets,
      })),
  };
}

export function anonymisedJob(job: JobForReview) {
  return {
    title: scrub(job.title, 150),
    description: scrub(job.description, 4000),
    employmentType: job.employmentType,
    workMode: job.workMode,
    minExperienceYears: job.minExperienceYears,
    minEducation: job.educationLevel,
    requiredSkills: job.requiredSkills.map((s) => scrub(s, 60)),
    niceToHaveSkills: job.preferredSkills.map((s) => scrub(s, 60)),
  };
}
