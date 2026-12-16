'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { EMPLOYMENT_TYPES, LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import { experienceSchema } from '@nearfeeds/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api, friendlyError } from '../../../lib/api-client';
import { applyApiError } from '../../../lib/forms';
import type { CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

type Experience = CandidateProfile['experiences'][number];
type FormIn = z.input<typeof experienceSchema>;
type FormOut = z.output<typeof experienceSchema>;

function monthYear(date: string | null): string {
  if (!date) return 'Present';
  return new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', {
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function ExperienceCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const [editing, setEditing] = useState<Experience | 'new' | null>(null);
  const [error, setError] = useState<string | null>(null);

  const remove = async (id: string) => {
    setError(null);
    try {
      const res = await api<{ data: CandidateProfile }>(`/candidates/me/experiences/${id}`, {
        method: 'DELETE',
      });
      onSaved(res.data);
    } catch (e) {
      setError(friendlyError(e, 'Could not remove.'));
    }
  };

  return (
    <Card
      id="experience"
      className="scroll-mt-32"
      title="Work experience"
      description={
        profile.totalExperienceMonths
          ? `${Math.floor(profile.totalExperienceMonths / 12)} years ${profile.totalExperienceMonths % 12} months in total`
          : undefined
      }
      actions={
        editing ? null : (
          <Button size="sm" variant="outline" onClick={() => setEditing('new')}>
            Add experience
          </Button>
        )
      }
    >
      <div className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        {profile.experiences.length === 0 && !editing ? (
          <p className="text-sm text-muted-foreground">No work experience added yet.</p>
        ) : null}
        <ul className="divide-y divide-border">
          {profile.experiences.map((e) =>
            editing !== 'new' && editing?.id === e.id ? null : (
              <li key={e.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
                <div className="text-sm">
                  <p className="font-medium">{e.title}</p>
                  <p>{e.companyName}</p>
                  <p className="text-muted-foreground">
                    {monthYear(e.startDate)} to {monthYear(e.endDate)}
                    {e.employmentType
                      ? ` · ${LABELS.employmentType[e.employmentType as keyof typeof LABELS.employmentType]}`
                      : ''}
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
          <ExperienceForm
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

function ExperienceForm({
  initial,
  onCancel,
  onSaved,
}: {
  initial: Experience | null;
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
    resolver: zodResolver(experienceSchema),
    defaultValues: {
      title: initial?.title ?? '',
      companyName: initial?.companyName ?? '',
      employmentType: (initial?.employmentType ?? '') as FormIn['employmentType'],
      location: initial?.location ?? '',
      startDate: initial?.startDate ?? '',
      endDate: initial?.endDate ?? '',
      description: initial?.description ?? '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>(
        initial ? `/candidates/me/experiences/${initial.id}` : '/candidates/me/experiences',
        { method: initial ? 'PUT' : 'POST', body: values },
      );
      onSaved(res.data);
    } catch (e) {
      setMessage(
        applyApiError(e, setError, ['title', 'companyName', 'startDate', 'endDate', 'description']),
      );
    }
  });

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4 rounded-lg border border-border p-4">
      {message ? <Alert tone="danger">{message}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="exp-title" label="Job title" error={errors.title?.message}>
          <Input id="exp-title" {...register('title')} />
        </Field>
        <Field id="exp-company" label="Employer" error={errors.companyName?.message}>
          <Input id="exp-company" {...register('companyName')} />
        </Field>
        <Field id="exp-type" label="Type of work">
          <Select id="exp-type" {...register('employmentType')}>
            <option value="">Not specified</option>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>
                {LABELS.employmentType[t]}
              </option>
            ))}
          </Select>
        </Field>
        <Field id="exp-location" label="Where" error={errors.location?.message}>
          <Input
            id="exp-location"
            placeholder="For example: Berlin, Germany"
            {...register('location')}
          />
        </Field>
        <Field id="exp-start" label="Started" error={errors.startDate?.message}>
          <Input id="exp-start" type="date" {...register('startDate')} />
        </Field>
        <Field
          id="exp-end"
          label="Ended"
          hint="Leave empty if you still work here"
          error={errors.endDate?.message}
        >
          <Input id="exp-end" type="date" {...register('endDate')} />
        </Field>
      </div>
      <Field id="exp-description" label="What you did" error={errors.description?.message}>
        <Textarea id="exp-description" rows={3} {...register('description')} />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" disabled={isSubmitting}>
          {initial ? 'Save experience' : 'Add experience'}
        </Button>
        <Button type="button" variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
