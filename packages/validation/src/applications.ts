import { COVER_NOTE_MAX } from '@nearfeeds/constants';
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
