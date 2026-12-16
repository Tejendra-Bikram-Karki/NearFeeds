import {
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  JOB_LIFETIME_DAYS,
  SCREENING_KINDS,
  SCREENING_PROMPT_MAX,
  SCREENING_QUESTIONS_MAX,
  MAX_RADIUS_KM,
  MIN_RADIUS_KM,
  WORK_MODES,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { optionalCountrySchema, optionalCurrencySchema } from './common';
import { optionalText } from './organizations';

const optionalInt = (min: number, max: number) =>
  z
    .union([z.literal(''), z.null(), z.coerce.number().int().min(min).max(max)])
    .optional()
    .transform((v) => (v === '' || v === null ? undefined : v));

/**
 * A screening question. Must-have questions decide "meets requirements":
 * yes/no needs the ideal answer, number needs at least `min`. Short answers
 * are read by people, so they can't be must-haves.
 */
export const screeningQuestionSchema = z
  .object({
    id: z.uuid().optional(),
    prompt: z
      .string()
      .trim()
      .min(5, 'Write the question.')
      .max(SCREENING_PROMPT_MAX, `Keep questions under ${SCREENING_PROMPT_MAX} characters.`),
    kind: z.enum(SCREENING_KINDS),
    mustHave: z.boolean().default(false),
    ideal: z.enum(['yes', 'no']).optional(),
    min: optionalInt(0, 100_000),
  })
  .superRefine((q, ctx) => {
    if (q.mustHave && q.kind === 'text') {
      ctx.addIssue({
        code: 'custom',
        path: ['mustHave'],
        message: 'Short answers cannot be must-haves.',
      });
    }
    if (q.mustHave && q.kind === 'number' && q.min === undefined) {
      ctx.addIssue({ code: 'custom', path: ['min'], message: 'Enter the minimum to accept.' });
    }
  })
  .transform((q) => ({
    ...q,
    ideal: q.kind === 'yes_no' ? (q.ideal ?? 'yes') : undefined,
    min: q.kind === 'number' ? q.min : undefined,
  }));
export type ScreeningQuestionInput = z.output<typeof screeningQuestionSchema>;

const jobFields = z.object({
  title: z.string().trim().min(3, 'Enter a job title.').max(150),
  description: z.string().trim().min(30, 'Describe the job in at least 30 characters.').max(10_000),
  categoryId: z.uuid('Choose a category.'),
  branchId: z
    .union([z.literal(''), z.null(), z.uuid()])
    .optional()
    .transform((v) => v || undefined),
  employmentType: z.enum(EMPLOYMENT_TYPES),
  workMode: z.enum(WORK_MODES),
  openings: z.coerce.number().int().min(1).max(1000).default(1),
  salaryMin: optionalInt(0, 10_000_000),
  salaryMax: optionalInt(0, 10_000_000),
  /** ISO 4217. Left out, the job uses the local currency of its branch. */
  currency: optionalCurrencySchema,
  salaryVisible: z.boolean().default(true),
  minExperienceYears: optionalInt(0, 50),
  educationLevel: z
    .union([z.literal(''), z.null(), z.enum(EDUCATION_LEVELS)])
    .optional()
    .transform((v) => v || undefined),
  benefits: z.array(z.string().trim().min(1).max(100)).max(15).default([]),
  requiredSkills: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  preferredSkills: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
  screeningQuestions: z
    .array(screeningQuestionSchema)
    .max(SCREENING_QUESTIONS_MAX, `Ask up to ${SCREENING_QUESTIONS_MAX} questions.`)
    .default([]),
  /** Remote jobs: the country applicants must live in. Left out means anywhere. */
  remoteCountryCode: optionalCountrySchema,
  remoteDistrict: optionalText(100),
  remoteProvince: optionalText(100),
  lifetimeDays: z.coerce
    .number()
    .int()
    .min(JOB_LIFETIME_DAYS.min)
    .max(JOB_LIFETIME_DAYS.max)
    .default(JOB_LIFETIME_DAYS.default),
  /** Values for the Jobs sector's admin-defined extra fields, by key. */
  fields: z
    .record(z.string().max(40), z.union([z.string().max(2000), z.number(), z.boolean(), z.null()]))
    .default({}),
});

const salaryOrdered = (j: { salaryMin?: number | undefined; salaryMax?: number | undefined }) =>
  j.salaryMin === undefined || j.salaryMax === undefined || j.salaryMin <= j.salaryMax;
const workplaceSet = (j: { workMode?: string | undefined; branchId?: string | undefined }) =>
  j.workMode === undefined || j.workMode === 'remote' || Boolean(j.branchId);

/** Create or replace a job posting. On-site and hybrid jobs need a branch. */
export const jobSchema = jobFields
  .refine(salaryOrdered, {
    message: 'The minimum must not be above the maximum.',
    path: ['salaryMax'],
  })
  .refine(workplaceSet, {
    message: 'Choose the branch where the work happens.',
    path: ['branchId'],
  });
export type JobInput = z.input<typeof jobSchema>;

export const jobActionSchema = z.object({
  action: z.enum(['publish', 'pause', 'resume', 'close']),
});

export const jobDecisionSchema = z.object({
  decision: z.enum(['approved', 'rejected']),
  reason: optionalText(1000),
});

export const adminJobListQuerySchema = z.object({
  status: z.enum(['pending_approval', 'published', 'rejected']).optional(),
  q: z.string().trim().max(100).optional(),
});

export const jobListQuerySchema = z.object({
  status: z
    .enum(['draft', 'pending_approval', 'published', 'paused', 'closed', 'rejected'])
    .optional(),
});

/** Any point on Earth: people search from wherever they are or plan to move to. */
const latLng = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

/**
 * Job discovery. The origin is a point (map pin, town or device position,
 * used for this request only) or the candidate's saved profile location.
 */
export const jobDiscoverySchema = z.object({
  origin: z.union([latLng, z.literal('profile')]),
  radiusKm: z.coerce.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM).default(10),
  q: optionalText(100),
  categoryId: z
    .union([z.literal(''), z.uuid()])
    .optional()
    .transform((v) => v || undefined),
  employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)).max(6).default([]),
  workModes: z
    .array(z.enum(['on_site', 'hybrid']))
    .max(2)
    .default([]),
  minSalary: optionalInt(0, 10_000_000),
  sort: z.enum(['newest', 'oldest', 'best', 'nearest']).default('newest'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.coerce.number().int().min(0).max(500).optional(),
});
export type JobDiscoveryInput = z.input<typeof jobDiscoverySchema>;

export const mapBoundsSchema = z.object({
  west: z.coerce.number().min(-180).max(180),
  south: z.coerce.number().min(-90).max(90),
  east: z.coerce.number().min(-180).max(180),
  north: z.coerce.number().min(-90).max(90),
});

export const candidateDiscoverySchema = z.object({
  branchId: z.uuid('Choose a branch to search around.'),
  radiusKm: z.coerce.number().min(MIN_RADIUS_KM).max(MAX_RADIUS_KM).default(10),
  jobId: z
    .union([z.literal(''), z.uuid()])
    .optional()
    .transform((v) => v || undefined),
  skills: z.array(z.string().trim().min(1).max(80)).max(10).default([]),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.coerce.number().int().min(0).max(500).optional(),
});

export const localitySearchSchema = z.object({ q: z.string().trim().min(1).max(100) });

/** A point to name ("use my location"). */
export const reverseGeocodeSchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export const candidateCategoriesSchema = z.object({
  categoryIds: z.array(z.uuid()).max(5, 'Choose up to 5 categories.'),
});

/** A page of a public job list (search-engine landing pages). */
export const browsePageSchema = z.object({
  page: z.coerce.number().int().min(1).max(500).default(1),
});
