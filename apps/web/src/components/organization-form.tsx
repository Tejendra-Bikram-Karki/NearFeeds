'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { COMPANY_SIZES, LABELS, ORGANIZATION_TYPES } from '@nearfeeds/constants';
import { Alert, Button, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import { organizationSchema } from '@nearfeeds/validation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import type { z } from 'zod';
import { applyApiError } from '../lib/forms';
import type { Organization } from '../lib/types';

type FormIn = z.input<typeof organizationSchema>;
export type OrganizationValues = z.output<typeof organizationSchema>;

const FIELDS = [
  'name',
  'legalName',
  'industry',
  'description',
  'website',
  'email',
  'phone',
  'panNumber',
  'registrationNumber',
  'foundedYear',
] as const;

/** Create or edit an organization's public and legal details. */
export function OrganizationForm({
  initial,
  submitLabel,
  onSubmit,
  disabled,
}: {
  initial?: Organization;
  submitLabel: string;
  onSubmit: (values: OrganizationValues) => Promise<void>;
  disabled?: boolean;
}) {
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const {
    register,
    handleSubmit,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<FormIn, unknown, OrganizationValues>({
    resolver: zodResolver(organizationSchema),
    defaultValues: {
      name: initial?.name ?? '',
      legalName: initial?.legalName ?? '',
      type: (initial?.type ?? 'private_company') as FormIn['type'],
      industry: initial?.industry ?? '',
      size: (initial?.size ?? '') as FormIn['size'],
      description: initial?.description ?? '',
      website: initial?.website ?? '',
      email: initial?.email ?? '',
      phone: initial?.phone ?? '',
      panNumber: initial?.panNumber ?? '',
      registrationNumber: initial?.registrationNumber ?? '',
      foundedYear: initial?.foundedYear ?? '',
    },
  });

  const submit = handleSubmit(async (values) => {
    setMessage(null);
    try {
      await onSubmit(values);
      if (initial) setMessage({ tone: 'success', text: 'Saved.' });
    } catch (e) {
      const text = applyApiError(e, setError, FIELDS);
      if (text) setMessage({ tone: 'danger', text });
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <fieldset disabled={disabled} className="space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="org-name" label="Name people know you by" error={errors.name?.message}>
            <Input id="org-name" {...register('name')} />
          </Field>
          <Field id="org-legal" label="Registered legal name" error={errors.legalName?.message}>
            <Input id="org-legal" {...register('legalName')} />
          </Field>
          <Field id="org-type" label="Type">
            <Select id="org-type" {...register('type')}>
              {ORGANIZATION_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LABELS.organizationType[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="org-size" label="Size">
            <Select id="org-size" {...register('size')}>
              <option value="">Not specified</option>
              {COMPANY_SIZES.map((s) => (
                <option key={s} value={s}>
                  {LABELS.companySize[s]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="org-industry" label="Industry" error={errors.industry?.message}>
            <Input
              id="org-industry"
              placeholder="For example: Hospitality"
              {...register('industry')}
            />
          </Field>
          <Field id="org-founded" label="Year founded" error={errors.foundedYear?.message}>
            <Input id="org-founded" inputMode="numeric" {...register('foundedYear')} />
          </Field>
          <Field id="org-website" label="Website" error={errors.website?.message}>
            <Input id="org-website" placeholder="https://" {...register('website')} />
          </Field>
          <Field id="org-email" label="Contact email" error={errors.email?.message}>
            <Input id="org-email" type="email" {...register('email')} />
          </Field>
          <Field
            id="org-phone"
            label="Contact phone"
            hint="With the country code, such as +977 or +44"
            error={errors.phone?.message}
          >
            <Input id="org-phone" type="tel" {...register('phone')} />
          </Field>
          <Field
            id="org-pan"
            label="Tax number"
            hint="PAN, VAT, EIN, GST or your country's business tax ID"
            error={errors.panNumber?.message}
          >
            <Input id="org-pan" {...register('panNumber')} />
          </Field>
          <Field
            id="org-reg"
            label="Company registration number"
            error={errors.registrationNumber?.message}
          >
            <Input id="org-reg" {...register('registrationNumber')} />
          </Field>
        </div>
        <Field
          id="org-description"
          label="About the organization"
          error={errors.description?.message}
        >
          <Textarea id="org-description" rows={4} {...register('description')} />
        </Field>
        {initial?.verification === 'verified' ? (
          <p className="text-sm text-muted-foreground">
            Changing the name, legal name, PAN or registration number removes the Business Verified
            badge until it is checked again.
          </p>
        ) : null}
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </fieldset>
    </form>
  );
}
