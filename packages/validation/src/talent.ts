import {
  AVAILABILITY,
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  GENDERS,
  LANGUAGE_PROFICIENCY,
  MIN_CANDIDATE_AGE_YEARS,
  PROFILE_VISIBILITY,
  WORK_MODES,
} from '@nearfeeds/constants';
import { z } from 'zod';
import { optionalCurrencySchema } from './common';
import { locationInputSchema, optionalText } from './organizations';

const isoDate = z.iso.date('Enter a valid date.');
const currentYear = new Date().getUTCFullYear();
const optionalInt = (min: number, max: number) =>
  z
    .union([z.literal(''), z.null(), z.coerce.number().int().min(min).max(max)])
    .optional()
    .transform((v) => (v === '' || v === null ? undefined : v));

function ageOn(dob: string, today = new Date()): number {
  const d = new Date(`${dob}T00:00:00Z`);
  let age = today.getUTCFullYear() - d.getUTCFullYear();
  const m = today.getUTCMonth() - d.getUTCMonth();
  if (m < 0 || (m === 0 && today.getUTCDate() < d.getUTCDate())) age -= 1;
  return age;
}

/** The basics and preferences of the candidate's own profile. */
export const candidateProfileSchema = z
  .object({
    headline: optionalText(150),
    summary: optionalText(3000),
    expectedSalaryMin: optionalInt(0, 10_000_000),
    expectedSalaryMax: optionalInt(0, 10_000_000),
    salaryCurrency: optionalCurrencySchema,
    availability: z.enum(AVAILABILITY).default('immediately'),
    employmentTypes: z.array(z.enum(EMPLOYMENT_TYPES)).max(6).default([]),
    workModes: z.array(z.enum(WORK_MODES)).max(3).default([]),
    preferredRadiusKm: z.coerce.number().int().min(1).max(100).default(10),
    gender: z
      .union([z.literal(''), z.enum(GENDERS)])
      .optional()
      .transform((v) => v || undefined),
    dateOfBirth: z
      .union([z.literal(''), isoDate])
      .optional()
      .transform((v) => v || undefined)
      .refine((v) => !v || ageOn(v) >= MIN_CANDIDATE_AGE_YEARS, {
        message: `You must be ${MIN_CANDIDATE_AGE_YEARS} or older.`,
      })
      .refine((v) => !v || ageOn(v) <= 100, { message: 'Check the year.' }),
  })
  .refine(
    (p) =>
      p.expectedSalaryMin === undefined ||
      p.expectedSalaryMax === undefined ||
      p.expectedSalaryMin <= p.expectedSalaryMax,
    { message: 'The minimum must not be above the maximum.', path: ['expectedSalaryMax'] },
  );
export type CandidateProfileInput = z.input<typeof candidateProfileSchema>;

export const visibilitySchema = z.object({
  visibility: z.enum(PROFILE_VISIBILITY),
  isPaused: z.boolean().default(false),
  hideContact: z.boolean().default(true),
});

export const candidateLocationSchema = z.object({ location: locationInputSchema });

export const experienceSchema = z
  .object({
    title: z.string().trim().min(2, 'Enter the job title.').max(150),
    companyName: z.string().trim().min(1, 'Enter the employer.').max(150),
    employmentType: z
      .union([z.literal(''), z.enum(EMPLOYMENT_TYPES)])
      .optional()
      .transform((v) => v || undefined),
    location: optionalText(150),
    startDate: isoDate,
    endDate: z
      .union([z.literal(''), z.null(), isoDate])
      .optional()
      .transform((v) => v || undefined),
    description: optionalText(3000),
  })
  .refine((e) => !e.endDate || e.endDate >= e.startDate, {
    message: 'The end date must be after the start date.',
    path: ['endDate'],
  })
  .refine((e) => e.startDate <= new Date().toISOString().slice(0, 10), {
    message: 'The start date cannot be in the future.',
    path: ['startDate'],
  });

export const educationSchema = z
  .object({
    level: z.enum(EDUCATION_LEVELS),
    institution: z.string().trim().min(2, 'Enter the school, college or university.').max(200),
    fieldOfStudy: optionalText(150),
    startYear: optionalInt(1950, currentYear + 1),
    endYear: optionalInt(1950, currentYear + 8),
    grade: optionalText(50),
  })
  .refine((e) => !e.startYear || !e.endYear || e.endYear >= e.startYear, {
    message: 'The end year must be after the start year.',
    path: ['endYear'],
  });

export const skillsSchema = z.object({
  skills: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(80),
        years: optionalInt(0, 60),
      }),
    )
    .max(50, 'Add up to 50 skills.'),
});

export const languagesSchema = z.object({
  languages: z
    .array(
      z.object({
        code: z.string().trim().min(2).max(8),
        proficiency: z.enum(LANGUAGE_PROFICIENCY),
      }),
    )
    .max(20),
});

export const resumeSchema = z.object({ documentId: z.uuid().nullable() });

export const blockOrganizationSchema = z.object({ organizationId: z.uuid() });

export const skillSearchSchema = z.object({
  q: z.string().trim().min(1).max(80),
});

/** Setting (or, with null, removing) my profile photo or cover image. */
export const profilePhotoSchema = z.object({
  kind: z.enum(['avatar', 'cover']),
  documentId: z.uuid().nullable(),
});
