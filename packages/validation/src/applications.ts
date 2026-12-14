import {
  APPLICATION_NOTE_MAX,
  APPLICATION_STATUSES,
  COVER_NOTE_MAX,
  EMPLOYER_APPLICATION_STATUSES,
  INTERVIEW_MODES,
  INTERVIEW_RECOMMENDATIONS,
  SCREENING_QUESTIONS_MAX,
  SCREENING_TEXT_ANSWER_MAX,
} from '@nearfeeds/constants';
import { z } from 'zod';

const optionalNote = z
  .string()
  .trim()
  .max(APPLICATION_NOTE_MAX, `Keep the note under ${APPLICATION_NOTE_MAX} characters.`)
  .optional()
  .transform((v) => (v ? v : null));

/** Applying to a job: an optional note to the employer. */
export const applySchema = z.object({
  coverNote: z
    .string()
    .trim()
    .max(COVER_NOTE_MAX, `Keep the note under ${COVER_NOTE_MAX} characters.`)
    .optional()
    .transform((v) => (v ? v : null)),
  /** Answers to the job's screening questions. */
  answers: z
    .array(
      z.object({
        questionId: z.uuid(),
        answer: z.union([
          z.boolean(),
          z.number().min(0).max(100_000),
          z.string().trim().max(SCREENING_TEXT_ANSWER_MAX),
        ]),
      }),
    )
    .max(SCREENING_QUESTIONS_MAX)
    .default([]),
});
export type ApplyInput = z.output<typeof applySchema>;

/** An employer moving an application through the pipeline, with an optional team note. */
export const applicationMoveSchema = z.object({
  status: z.enum(EMPLOYER_APPLICATION_STATUSES),
  note: optionalNote,
});

/** Handing an application to a teammate (null takes it off everyone's list). */
export const applicationAssignSchema = z.object({
  memberId: z.uuid().nullable(),
  note: optionalNote,
});

/** A private team note on an application. Candidates never see notes. */
export const applicationNoteSchema = z.object({
  note: z
    .string()
    .trim()
    .min(1, 'Write a note.')
    .max(APPLICATION_NOTE_MAX, `Keep the note under ${APPLICATION_NOTE_MAX} characters.`),
});

export const orgApplicationsQuerySchema = z.object({
  jobId: z.uuid().optional(),
  status: z.enum(APPLICATION_STATUSES).optional(),
  /** "me" lists only applications assigned to the caller. */
  assigned: z.enum(['me']).optional(),
  /** "passed" lists only applicants who meet every must-have screening answer. */
  screening: z.enum(['passed']).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
  cursor: z.uuid().optional(),
});

/** Scheduling an interview. It must be in the future and within a year. */
export const interviewScheduleSchema = z
  .object({
    scheduledAt: z.iso.datetime({ offset: true }),
    durationMinutes: z.coerce.number().int().min(10).max(480).default(30),
    mode: z.enum(INTERVIEW_MODES),
    location: z
      .string()
      .trim()
      .max(300, 'Keep the place or link under 300 characters.')
      .optional()
      .transform((v) => (v ? v : null)),
    interviewerMemberId: z.uuid(),
    messageToCandidate: optionalNote,
  })
  .superRefine((v, ctx) => {
    const at = new Date(v.scheduledAt).getTime();
    if (at < Date.now() - 60_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduledAt'],
        message: 'Pick a time in the future.',
      });
    } else if (at > Date.now() + 366 * 86_400_000) {
      ctx.addIssue({
        code: 'custom',
        path: ['scheduledAt'],
        message: 'Pick a time within a year.',
      });
    }
    if (v.mode !== 'phone' && !v.location) {
      ctx.addIssue({
        code: 'custom',
        path: ['location'],
        message: v.mode === 'video' ? 'Add the meeting link.' : 'Add the address.',
      });
    }
  });
export type InterviewScheduleInput = z.output<typeof interviewScheduleSchema>;

/** Recording how an interview went, or cancelling it. */
export const interviewUpdateSchema = z.discriminatedUnion('action', [
  z.object({
    action: z.literal('complete'),
    recommendation: z.enum(INTERVIEW_RECOMMENDATIONS),
    feedback: z
      .string()
      .trim()
      .min(1, 'Write a few words about the interview.')
      .max(APPLICATION_NOTE_MAX, `Keep the feedback under ${APPLICATION_NOTE_MAX} characters.`),
  }),
  z.object({ action: z.literal('cancel'), reason: optionalNote }),
]);
export type InterviewUpdateInput = z.output<typeof interviewUpdateSchema>;

/** Marking notifications read: the given ones, or all when none are given. */
export const notificationsReadSchema = z.object({
  ids: z.array(z.uuid()).max(100).optional(),
});
