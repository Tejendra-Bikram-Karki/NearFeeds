import {
  MATCH_ALGORITHM_VERSION,
  MATCH_BANDS,
  MATCH_WEIGHT_SET_VERSION,
  MATCH_WEIGHTS,
  type MatchFactor,
} from '@nearfeeds/constants';

const EDUCATION_RANK: Record<string, number> = {
  below_see: 0,
  see: 1,
  plus_two: 2,
  diploma: 3,
  bachelor: 4,
  master: 5,
  doctorate: 6,
};

const AVAILABILITY_SCORE: Record<string, number> = {
  immediately: 1,
  within_2_weeks: 0.75,
  within_1_month: 0.5,
  within_3_months: 0.25,
  not_looking: 0,
};

/**
 * What the scorer may know about a candidate. Gender, age, date of birth and
 * other protected attributes are deliberately absent, so they cannot be used.
 */
export interface CandidateFacts {
  skillIds: ReadonlySet<string>;
  totalExperienceMonths: number;
  hasExperienceEntries: boolean;
  expectedSalaryMin: number | null;
  expectedSalaryMax: number | null;
  /** ISO 4217 of the expected salary. Salaries in other currencies are not compared. */
  salaryCurrency?: string;
  categoryIds: ReadonlySet<string>;
  highestEducation: string | null;
  availability: string;
}

export interface JobFacts {
  requiredSkillIds: readonly string[];
  preferredSkillIds: readonly string[];
  minExperienceYears: number | null;
  salaryMin: number | null;
  salaryMax: number | null;
  /** ISO 4217 of the salary. */
  currency?: string;
  categoryId: string | null;
  educationLevel: string | null;
  isRemote: boolean;
}

export interface MatchResult {
  score: number;
  reasons: string[];
  missing: MatchFactor[];
  factors: Partial<Record<MatchFactor, number>>;
  algorithmVersion: string;
  weightSetVersion: string;
}

const clamp = (v: number) => Math.min(1, Math.max(0, v));

export function highestEducation(levels: readonly string[]): string | null {
  let best: string | null = null;
  for (const l of levels) {
    if (!(l in EDUCATION_RANK)) continue;
    if (best === null || EDUCATION_RANK[l]! > EDUCATION_RANK[best]!) best = l;
  }
  return best;
}

/**
 * Scores a candidate against a job: each factor is 0 to 1 with a reason, the
 * total is the weighted sum scaled to 0 to 100. Remote jobs leave proximity
 * out and rescale the other weights.
 */
export function scoreMatch(
  candidate: CandidateFacts,
  job: JobFacts,
  distance: { meters: number; radiusMeters: number } | null,
): MatchResult {
  const factors: Partial<Record<MatchFactor, number>> = {};
  const reasons: string[] = [];
  const missing: MatchFactor[] = [];

  // Skills
  const req = job.requiredSkillIds;
  const pref = job.preferredSkillIds;
  if (req.length === 0 && pref.length === 0) {
    factors.skills = 0.5;
  } else if (candidate.skillIds.size === 0) {
    factors.skills = 0;
    missing.push('skills');
  } else {
    const reqHeld = req.filter((id) => candidate.skillIds.has(id)).length;
    const prefHeld = pref.filter((id) => candidate.skillIds.has(id)).length;
    const reqShare = req.length ? reqHeld / req.length : null;
    const prefShare = pref.length ? prefHeld / pref.length : null;
    factors.skills =
      reqShare !== null && prefShare !== null
        ? 0.8 * reqShare + 0.2 * prefShare
        : (reqShare ?? prefShare ?? 0);
    if (req.length) reasons.push(`Has ${reqHeld} of ${req.length} required skills`);
    if (pref.length && prefHeld) reasons.push(`Has ${prefHeld} of ${pref.length} preferred skills`);
  }

  // Proximity
  if (!job.isRemote && distance) {
    factors.proximity = clamp(1 - distance.meters / distance.radiusMeters);
  }

  // Experience
  const minMonths = (job.minExperienceYears ?? 0) * 12;
  if (minMonths === 0) {
    factors.experience = 1;
  } else if (!candidate.hasExperienceEntries) {
    factors.experience = 0;
    missing.push('experience');
  } else {
    const have = candidate.totalExperienceMonths;
    factors.experience = have >= minMonths ? 1 : clamp((have - minMonths / 2) / (minMonths / 2));
    reasons.push(
      have >= minMonths
        ? `Meets the ${job.minExperienceYears}+ years of experience asked for`
        : `Has ${Math.floor(have / 12)} of ${job.minExperienceYears} years of experience asked for`,
    );
  }

  // Salary
  if (
    (job.salaryMin === null && job.salaryMax === null) ||
    (job.currency && candidate.salaryCurrency && job.currency !== candidate.salaryCurrency)
  ) {
    // No salary given, or one we cannot compare without exchange rates.
    factors.salary = 0.5;
  } else if (candidate.expectedSalaryMin === null && candidate.expectedSalaryMax === null) {
    factors.salary = 0;
    missing.push('salary');
  } else {
    const jobMax = job.salaryMax ?? job.salaryMin!;
    const wantMin = candidate.expectedSalaryMin ?? candidate.expectedSalaryMax!;
    if (wantMin <= jobMax) {
      factors.salary = 1;
      reasons.push('Salary fits your expectation');
    } else {
      factors.salary = clamp(1 - (wantMin - jobMax) / wantMin);
    }
  }

  // Category
  if (!job.categoryId) {
    factors.category = 0.5;
  } else if (candidate.categoryIds.size === 0) {
    factors.category = 0;
    missing.push('category');
  } else {
    factors.category = candidate.categoryIds.has(job.categoryId) ? 1 : 0;
    if (factors.category === 1) reasons.push('In a job category you prefer');
  }

  // Education
  if (!job.educationLevel || !(job.educationLevel in EDUCATION_RANK)) {
    factors.education = 1;
  } else if (!candidate.highestEducation) {
    factors.education = 0;
    missing.push('education');
  } else {
    const gap = EDUCATION_RANK[job.educationLevel]! - EDUCATION_RANK[candidate.highestEducation]!;
    factors.education = gap <= 0 ? 1 : gap === 1 ? 0.5 : 0;
    if (gap <= 0) reasons.push('Meets the education asked for');
  }

  // Availability
  factors.availability = AVAILABILITY_SCORE[candidate.availability] ?? 0;

  // Weighted sum; weights of factors left out (proximity for remote) are rescaled.
  let total = 0;
  let weightSum = 0;
  for (const [factor, weight] of Object.entries(MATCH_WEIGHTS) as [MatchFactor, number][]) {
    const value = factors[factor];
    if (value === undefined) continue;
    total += weight * value;
    weightSum += weight;
  }
  const score = weightSum ? Math.round((total / weightSum) * 100) : 0;

  return {
    score,
    reasons,
    missing,
    factors,
    algorithmVersion: MATCH_ALGORITHM_VERSION,
    weightSetVersion: MATCH_WEIGHT_SET_VERSION,
  };
}

/**
 * Ordering bands (SRS 9.1): nearby and strong, nearby and reasonable, further
 * and strong, everything else. Nearby means within half the radius.
 */
export function bandOf(score: number, meters: number, radiusMeters: number): number {
  const nearby = meters <= radiusMeters / 2;
  if (nearby && score >= MATCH_BANDS.strong) return 0;
  if (nearby && score >= MATCH_BANDS.reasonable) return 1;
  if (!nearby && score >= MATCH_BANDS.strong) return 2;
  return 3;
}

/** Distance shown to people: whole kilometres, "under 1 km" below that. */
export function roundedKm(meters: number): number {
  return meters < 1000 ? 0 : Math.round(meters / 1000);
}
