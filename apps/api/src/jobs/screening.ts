import { randomUUID } from 'node:crypto';
import type { ScreeningKind } from '@nearfeeds/constants';
import type { ApplyInput, ScreeningQuestionInput } from '@nearfeeds/validation';
import { badRequest } from '../common/errors';

/** A screening question as stored on a job posting. */
export interface ScreeningQuestion {
  id: string;
  prompt: string;
  kind: ScreeningKind;
  mustHave: boolean;
  ideal?: 'yes' | 'no';
  min?: number;
}

/** One answer as snapshotted on an application, with the question it answered. */
export interface ScreeningAnswer extends ScreeningQuestion {
  answer: boolean | number | string;
  /** Whether the answer meets the employer's bar; null for short answers. */
  meets: boolean | null;
}

/** Keeps given ids (so edits don't orphan answers) and assigns new ones. */
export function storeQuestions(input: ScreeningQuestionInput[]): ScreeningQuestion[] {
  const seen = new Set<string>();
  return input.map((q) => {
    const id = q.id && !seen.has(q.id) ? q.id : randomUUID();
    seen.add(id);
    const out: ScreeningQuestion = { id, prompt: q.prompt, kind: q.kind, mustHave: q.mustHave };
    if (q.kind === 'yes_no') out.ideal = q.ideal ?? 'yes';
    if (q.kind === 'number' && q.min !== undefined) out.min = q.min;
    return out;
  });
}

/** Reads the JSON column defensively. */
export function readQuestions(value: unknown): ScreeningQuestion[] {
  return Array.isArray(value) ? (value as ScreeningQuestion[]) : [];
}

/** What applicants see: never the ideal answers or minimums. */
export function publicQuestions(questions: ScreeningQuestion[]) {
  return questions.map(({ id, prompt, kind }) => ({ id, prompt, kind }));
}

function meets(q: ScreeningQuestion, answer: boolean | number | string): boolean | null {
  if (q.kind === 'yes_no') return answer === (q.ideal !== 'no');
  if (q.kind === 'number') return q.min === undefined ? null : (answer as number) >= q.min;
  return null;
}

/**
 * Checks every question is answered with the right type and scores the
 * must-haves. `passed` is null when the job asks nothing.
 */
export function scoreAnswers(
  questions: ScreeningQuestion[],
  answers: ApplyInput['answers'],
): { snapshot: ScreeningAnswer[] | null; passed: boolean | null } {
  if (questions.length === 0) return { snapshot: null, passed: null };
  const byId = new Map(answers.map((a) => [a.questionId, a.answer]));
  const snapshot = questions.map((q) => {
    const answer = byId.get(q.id);
    const ok =
      (q.kind === 'yes_no' && typeof answer === 'boolean') ||
      (q.kind === 'number' && typeof answer === 'number' && Number.isFinite(answer)) ||
      (q.kind === 'text' && typeof answer === 'string' && answer.length > 0);
    if (!ok) throw badRequest(`Answer this question: ${q.prompt}`);
    return { ...q, answer: answer!, meets: meets(q, answer!) };
  });
  const passed = snapshot.every((a) => !a.mustHave || a.meets === true);
  return { snapshot, passed };
}
