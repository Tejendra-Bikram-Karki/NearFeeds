'use client';

import {
  SCREENING_KIND_LABELS,
  SCREENING_KINDS,
  SCREENING_PROMPT_MAX,
  SCREENING_QUESTIONS_MAX,
  SCREENING_TEMPLATES,
  type ScreeningKind,
} from '@nearfeeds/constants';
import { Button, Input, Select } from '@nearfeeds/ui';
import type { ScreeningQuestion } from '../lib/types';

/** A question being edited; `key` keeps React rows stable before the server assigns ids. */
export interface DraftQuestion {
  key: string;
  id?: string | undefined;
  prompt: string;
  kind: ScreeningKind;
  mustHave: boolean;
  ideal: 'yes' | 'no';
  min: string;
}

let seq = 0;
const nextKey = () => `q${++seq}`;

export function toDrafts(questions: ScreeningQuestion[] | undefined): DraftQuestion[] {
  return (questions ?? []).map((q) => ({
    key: nextKey(),
    id: q.id,
    prompt: q.prompt,
    kind: q.kind,
    mustHave: q.mustHave ?? false,
    ideal: q.ideal ?? 'yes',
    min: q.min === undefined ? '' : String(q.min),
  }));
}

export function fromDrafts(drafts: DraftQuestion[]) {
  return drafts.map((d) => ({
    ...(d.id ? { id: d.id } : {}),
    prompt: d.prompt,
    kind: d.kind,
    mustHave: d.kind === 'text' ? false : d.mustHave,
    ...(d.kind === 'yes_no' ? { ideal: d.ideal } : {}),
    ...(d.kind === 'number' ? { min: d.min } : {}),
  }));
}

/**
 * Screening questions on the job form, LinkedIn-style: one-tap templates,
 * an ideal answer per question and a "must-have" switch that the applicant
 * list can filter on.
 */
export function ScreeningEditor({
  value,
  onChange,
  error,
}: {
  value: DraftQuestion[];
  onChange: (next: DraftQuestion[]) => void;
  error?: string | null | undefined;
}) {
  const full = value.length >= SCREENING_QUESTIONS_MAX;
  const used = new Set(value.map((q) => q.prompt));
  const update = (key: string, patch: Partial<DraftQuestion>) =>
    onChange(value.map((q) => (q.key === key ? { ...q, ...patch } : q)));
  const add = (q: Omit<DraftQuestion, 'key'>) => onChange([...value, { key: nextKey(), ...q }]);

  return (
    <section
      aria-labelledby="screening-heading"
      className="space-y-3 rounded-lg border border-border p-4"
    >
      <div>
        <h3 id="screening-heading" className="text-sm font-semibold">
          Screening questions
        </h3>
        <p className="text-sm text-muted-foreground">
          Applicants answer these when they apply. Mark a question as a must-have to filter
          applicants who meet it. Up to {SCREENING_QUESTIONS_MAX}.
        </p>
      </div>

      {value.map((q, i) => (
        <fieldset
          key={q.key}
          className="space-y-3 rounded-md border border-border bg-muted/30 p-3"
          aria-label={`Question ${i + 1}`}
        >
          <div className="flex items-start gap-2">
            <div className="min-w-0 flex-1">
              <label htmlFor={`sq-${q.key}`} className="sr-only">
                Question {i + 1} text
              </label>
              <Input
                id={`sq-${q.key}`}
                value={q.prompt}
                maxLength={SCREENING_PROMPT_MAX}
                placeholder="Ask something applicants can answer quickly"
                onChange={(e) => update(q.key, { prompt: e.target.value })}
              />
            </div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              aria-label={`Remove question ${i + 1}`}
              onClick={() => onChange(value.filter((x) => x.key !== q.key))}
            >
              Remove
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <label className="flex items-center gap-2">
              <span className="text-muted-foreground">Answer type</span>
              <Select
                aria-label={`Answer type for question ${i + 1}`}
                value={q.kind}
                className="h-8 w-auto"
                onChange={(e) =>
                  update(q.key, {
                    kind: e.target.value as ScreeningKind,
                    mustHave: e.target.value === 'text' ? false : q.mustHave,
                  })
                }
              >
                {SCREENING_KINDS.map((k) => (
                  <option key={k} value={k}>
                    {SCREENING_KIND_LABELS[k]}
                  </option>
                ))}
              </Select>
            </label>
            {q.kind === 'yes_no' ? (
              <label className="flex items-center gap-2">
                <span className="text-muted-foreground">Ideal answer</span>
                <Select
                  aria-label={`Ideal answer for question ${i + 1}`}
                  value={q.ideal}
                  className="h-8 w-auto"
                  onChange={(e) => update(q.key, { ideal: e.target.value as 'yes' | 'no' })}
                >
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                </Select>
              </label>
            ) : null}
            {q.kind === 'number' ? (
              <label className="flex items-center gap-2">
                <span className="text-muted-foreground">At least</span>
                <Input
                  aria-label={`Minimum for question ${i + 1}`}
                  inputMode="numeric"
                  className="h-8 w-20"
                  value={q.min}
                  onChange={(e) => update(q.key, { min: e.target.value.replace(/\D/g, '') })}
                />
              </label>
            ) : null}
            {q.kind !== 'text' ? (
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  className="size-4 accent-primary"
                  checked={q.mustHave}
                  onChange={(e) => update(q.key, { mustHave: e.target.checked })}
                />
                Must-have
              </label>
            ) : null}
          </div>
        </fieldset>
      ))}

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}

      {!full ? (
        <div className="space-y-2">
          <div className="flex flex-wrap gap-2">
            {SCREENING_TEMPLATES.filter((t) => !used.has(t.prompt)).map((t) => (
              <button
                key={t.prompt}
                type="button"
                className="rounded-full border border-border px-3 py-1 text-left text-xs hover:bg-muted"
                onClick={() =>
                  add({
                    prompt: t.prompt,
                    kind: t.kind,
                    mustHave: false,
                    ideal: t.ideal ?? 'yes',
                    min: t.min === undefined ? '' : String(t.min),
                  })
                }
              >
                + {t.prompt}
              </button>
            ))}
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() =>
              add({ prompt: '', kind: 'yes_no', mustHave: false, ideal: 'yes', min: '' })
            }
          >
            + Write your own question
          </Button>
        </div>
      ) : null}
    </section>
  );
}
