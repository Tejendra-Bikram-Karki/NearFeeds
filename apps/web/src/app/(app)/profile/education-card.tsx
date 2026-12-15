'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { EDUCATION_LEVELS, LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select } from '@nearfeeds/ui';
import { educationSchema } from '@nearfeeds/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../lib/api-client';
import { applyApiError } from '../../../lib/forms';
import type { CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

type Education = CandidateProfile['educations'][number];
type FormIn = z.input<typeof educationSchema>;
type FormOut = z.output<typeof educationSchema>;

export function EducationCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const [editing, setEditing] = useState<Education | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string) => {
    setError(null);
    try {
      const res = await api<{ data: CandidateProfile }>(`/candidates/me/educations/${id}`, {
        method: 'DELETE',
      });
      onSaved(res.data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not remove.');
    }
  };

  return (
    <Card
      id="education"
      className="scroll-mt-32"
      title="Education"
      actions={
        editing ? null : (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            Add education
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {profile.educations.length === 0 && !editing ? (
          <p className="text-sm text-muted-foreground">No education added yet.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {profile.educations.map((e) =>
            editing !== 'new' && editing?.id === e.id ? null : (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="text-sm">
                  <p className="font-medium">
                    {LABELS.educationLevel[e.level as keyof typeof LABELS.educationLevel] ??
                      e.level}
                    {e.fieldOfStudy ? `, ${e.fieldOfStudy}` : ''}
                  </p>
                  <p>{e.institution}</p>
                  <p className="text-muted-foreground">
                    {[e.startYear, e.endYear].filter(Boolean).join(' to ')}
                    {e.grade ? ` · ${e.grade}` : ''}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button size="sm" variant="ghost" onClick={() => setEditing(e)}>
                    Edit
                  </Button>
                  <Button size="sm" variant="ghost" onClick={() => void remove(e.id)}>
                    Remove
                  </Button>
                </div>
              </li>
            ),
          )}
        </ul>
        {editing ? (
          <EducationForm
            key={editing === 'new' ? 'new' : editing.id}
            initial={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={(p) => {
              onSaved(p);
              setEditing(null);
            }}
          />
        ) : null}
      </div>
    </Card>
  );
}

function EducationForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: Education | null;
  onCancel: () => void;
  onSaved: OnProfile;
}) {
  const [message, setMessage] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(educationSchema),
    defaultValues: {
      level: (initial?.level ?? 'bachelor') as FormIn['level'],
      institution: initial?.institution ?? '',
      fieldOfStudy: initial?.fieldOfStudy ?? '',
      startYear: initial?.startYear ?? '',
      endYear: initial?.endYear ?? '',
      grade: initial?.grade ?? '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>(
        initial ? `/candidates/me/educations/${initial.id}` : '/candidates/me/educations',
        { method: initial ? 'PUT' : 'POST', body: values },
      );
      onSaved(res.data);
    } catch (e) {
      setMessage(
        applyApiError(e, setError, ['institution', 'fieldOfStudy', 'startYear', 'endYear']),
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border border-border p-4">
      {message ? <Alert tone="danger">{message}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="edu-level" label="Level">
          <Select id="edu-level" {...register('level')}>
            {EDUCATION_LEVELS.map((l) => (
              <option key={l} value={l}>
                {LABELS.educationLevel[l]}
              </option>
            ))}
          </Select>
        </Field>
        <Field
          id="edu-institution"
          label="School, college or university"
          error={errors.institution?.message}
        >
          <Input id="edu-institution" {...register('institution')} />
        </Field>
        <Field id="edu-field" label="Field of study" error={errors.fieldOfStudy?.message}>
          <Input
            id="edu-field"
            placeholder="For example: Business Studies"
            {...register('fieldOfStudy')}
          />
        </Field>
        <Field id="edu-grade" label="Grade or GPA" error={errors.grade?.message}>
          <Input id="edu-grade" {...register('grade')} />
        </Field>
        <Field id="edu-start" label="Start year" error={errors.startYear?.message}>
          <Input id="edu-start" inputMode="numeric" {...register('startYear')} />
        </Field>
        <Field id="edu-end" label="End year" error={errors.endYear?.message}>
          <Input id="edu-end" inputMode="numeric" {...register('endYear')} />
        </Field>
      </div>
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {initial ? 'Save education' : 'Add education'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
