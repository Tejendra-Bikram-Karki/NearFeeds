import {
  APPLICATION_STATUSES,
  COVER_NOTE_MAX,
  EMPLOYER_APPLICATION_STATUSES,
} from '@nearfeeds/constants';
import { z } from 'zod';

/** Applying to a job: an optional note to the employer. */
export const applySchema = z.object({
  coverNote: z
    .string()
    .trim()
    .max(COVER_NOTE_MAX, `Keep the note under ${COVER_NOTE_MAX} characters.`)
    .optional()
    .transform((v) => (v ? v : null)),
});
export type ApplyInput = z.output<typeof applySchema>;

/** An employer moving an application through the pipeline. */
export const applicationMoveSchema = z.object({
  status: z.enum(EMPLOYER_APPLICATION_STATUSES),
});

export const orgApplicationsQuerySchema = z.object({
  jobId: z.uuid().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});
