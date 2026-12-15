'use client';

import type { SectorField, SectorFieldValue } from '@nearfeeds/constants';
import { Field, Input, Select, Textarea } from '@nearfeeds/ui';

export type FieldDraft = Record<string, string | boolean>;

/** Form values for a listing's extra fields, from what it saved. */
export function fieldDraft(
  fields: SectorField[],
  saved: Record<string, SectorFieldValue> | undefined,
): FieldDraft {
  return Object.fromEntries(
    fields.map((f) => {
      const v = saved?.[f.key];
      return [f.key, f.type === 'yes_no' ? v === true : v === undefined ? '' : String(v)];
    }),
  );
}

/** The inputs for a sector's extra fields, as a platform admin defined them. */
export function SectorFieldInputs({
  fields,
  values,
  errors,
  onChange,
}: {
  fields: SectorField[];
  values: FieldDraft;
  errors: Record<string, string>;
  onChange: (key: string, value: string | boolean) => void;
}) {
  if (!fields.length) return null;
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      {fields.map((f) => {
        const id = `field-${f.key}`;
        const label = f.required ? f.label : `${f.label} (optional)`;
        const value = values[f.key];
        const wide = f.type === 'long_text';
        if (f.type === 'yes_no') {
          return (
            <label
              key={f.key}
              className="flex items-start gap-3 rounded-xl border border-border p-3 text-sm sm:self-end"
            >
              <input
                type="checkbox"
                className="mt-0.5 size-4 accent-primary"
                checked={value === true}
                onChange={(e) => onChange(f.key, e.target.checked)}
              />
              <span>
                <span className="font-medium">{f.label}</span>
                {f.help ? (
                  <span className="block text-xs text-muted-foreground">{f.help}</span>
                ) : null}
              </span>
            </label>
          );
        }
        return (
          <div key={f.key} className={wide ? 'sm:col-span-2' : undefined}>
            <Field id={id} label={label} hint={f.help ?? undefined} error={errors[f.key]}>
              {f.type === 'choice' ? (
                <Select
                  id={id}
                  value={String(value ?? '')}
                  onChange={(e) => onChange(f.key, e.target.value)}
                >
                  <option value="">Choose...</option>
                  {f.options.map((o) => (
                    <option key={o} value={o}>
                      {o}
                    </option>
                  ))}
                </Select>
              ) : f.type === 'long_text' ? (
                <Textarea
                  id={id}
                  rows={3}
                  value={String(value ?? '')}
                  onChange={(e) => onChange(f.key, e.target.value)}
                />
              ) : (
                <Input
                  id={id}
                  type={f.type === 'date' ? 'date' : f.type === 'link' ? 'url' : 'text'}
                  inputMode={f.type === 'number' ? 'decimal' : undefined}
                  placeholder={f.type === 'link' ? 'https://' : undefined}
                  value={String(value ?? '')}
                  onChange={(e) => onChange(f.key, e.target.value)}
                />
              )}
            </Field>
          </div>
        );
      })}
    </div>
  );
}
