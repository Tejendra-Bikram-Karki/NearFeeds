'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import {
  AVAILABILITY,
  CURRENCY_CODES,
  EMPLOYMENT_TYPES,
  GENDERS,
  LABELS,
  WORK_MODES,
} from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import { candidateProfileSchema } from '@nearfeeds/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { api } from '../../../lib/api-client';
import { applyApiError } from '../../../lib/forms';
import { defaultCurrency } from '../../../lib/geo';
import type { CandidateProfile } from '../../../lib/types';
import type { OnProfile } from './profile-editor';

type FormIn = z.input<typeof candidateProfileSchema>;
type FormOut = z.output<typeof candidateProfileSchema>;

export function BasicsForm({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, FormOut>({
    resolver: zodResolver(candidateProfileSchema),
    defaultValues: {
      headline: profile.headline ?? '',
      summary: profile.summary ?? '',
      expectedSalaryMin: profile.expectedSalaryMin ?? '',
      expectedSalaryMax: profile.expectedSalaryMax ?? '',
      // No salary yet: start with the local currency of where they live.
      salaryCurrency:
        profile.expectedSalaryMin === null && profile.expectedSalaryMax === null
          ? defaultCurrency(profile.location?.countryCode)
          : profile.salaryCurrency,
      availability: profile.availability as FormIn['availability'],
      employmentTypes: profile.employmentTypes as FormIn['employmentTypes'],
      workModes: profile.workModes as FormIn['workModes'],
      preferredRadiusKm: profile.preferredRadiusKm,
      gender: (profile.gender ?? '') as FormIn['gender'],
      dateOfBirth: profile.dateOfBirth ?? '',
    },
  });

  const onSubmit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      const res = await api<{ data: CandidateProfile }>('/candidates/me', {
        method: 'PUT',
        body: values,
      });
      onSaved(res.data);
      setMessage({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      const text = applyApiError(e, setError, [
        'headline',
        'summary',
        'expectedSalaryMin',
        'expectedSalaryMax',
        'salaryCurrency',
        'dateOfBirth',
      ]);
      if (text) setMessage({ tone: 'danger', text });
    }
  });

  return (
    <Card title="About you and the work you want">
      <form onSubmit={onSubmit} noValidate className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        <Field
          id="headline"
          label="Headline"
          hint="For example: Accountant with 4 years of Tally experience"
          error={errors.headline?.message}
        >
          <Input id="headline" {...register('headline')} />
        </Field>
        <Field id="summary" label="Summary" error={errors.summary?.message}>
          <Textarea id="summary" rows={4} {...register('summary')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="salaryCurrency" label="Currency" error={errors.salaryCurrency?.message}>
            <Select id="salaryCurrency" {...register('salaryCurrency')}>
              {CURRENCY_CODES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="expectedSalaryMin"
            label="Expected salary from (per month)"
            error={errors.expectedSalaryMin?.message}
          >
            <Input id="expectedSalaryMin" inputMode="numeric" {...register('expectedSalaryMin')} />
          </Field>
          <Field
            id="expectedSalaryMax"
            label="Up to (per month)"
            error={errors.expectedSalaryMax?.message}
          >
            <Input id="expectedSalaryMax" inputMode="numeric" {...register('expectedSalaryMax')} />
          </Field>
          <Field id="availability" label="Available to start">
            <Select id="availability" {...register('availability')}>
              {AVAILABILITY.map((a) => (
                <option key={a} value={a}>
                  {LABELS.availability[a]}
                </option>
              ))}
            </Select>
          </Field>
        </div>
        <fieldset>
          <legend className="text-sm font-medium">Job types</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {EMPLOYMENT_TYPES.map((t) => (
              <label key={t} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  value={t}
                  className="size-4 accent-primary"
                  {...register('employmentTypes')}
                />
                {LABELS.employmentType[t]}
              </label>
            ))}
          </div>
        </fieldset>
        <fieldset>
          <legend className="text-sm font-medium">Work mode</legend>
          <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
            {WORK_MODES.map((m) => (
              <label key={m} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  value={m}
                  className="size-4 accent-primary"
                  {...register('workModes')}
                />
                {LABELS.workMode[m]}
              </label>
            ))}
          </div>
        </fieldset>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field id="preferredRadiusKm" label="How far you will travel (km)">
            <Input
              id="preferredRadiusKm"
              type="number"
              min={1}
              max={100}
              {...register('preferredRadiusKm')}
            />
          </Field>
          <Field id="gender" label="Gender (optional, never shown to employers)">
            <Select id="gender" {...register('gender')}>
              <option value="">Not set</option>
              {GENDERS.map((g) => (
                <option key={g} value={g}>
                  {LABELS.gender[g]}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="dateOfBirth"
            label="Date of birth (optional, never shown)"
            error={errors.dateOfBirth?.message}
          >
            <Input id="dateOfBirth" type="date" {...register('dateOfBirth')} />
          </Field>
        </div>
        <Button type="submit" disabled={isSubmitting}>
          Save details
        </Button>
      </form>
    </Card>
  );
}
