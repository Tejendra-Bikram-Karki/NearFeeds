'use client';

import {
  countryOptions,
  CURRENCY_CODES,
  currencyForCountry,
  EDUCATION_LEVELS,
  EMPLOYMENT_TYPES,
  JOB_LIFETIME_DAYS,
  LABELS,
  type SectorField,
  type SectorFieldValue,
  WORK_MODES,
} from '@nearfeeds/constants';
import { Alert, Button, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import { useMemo, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { applyApiError } from '../lib/forms';
import { ApiError } from '../lib/api-client';
import type { Branch, Category, EmployerJob } from '../lib/types';
import { useApi } from '../lib/use-api';
import { type FieldDraft, SectorFieldInputs, fieldDraft } from './sector-fields';
import { type DraftQuestion, fromDrafts, ScreeningEditor, toDrafts } from './screening-editor';

interface Values {
  title: string;
  description: string;
  categoryId: string;
  branchId: string;
  employmentType: string;
  workMode: string;
  openings: string;
  salaryMin: string;
  salaryMax: string;
  salaryVisible: boolean;
  currency: string;
  minExperienceYears: string;
  educationLevel: string;
  requiredSkills: string;
  preferredSkills: string;
  benefits: string;
  remoteCountryCode: string;
  remoteDistrict: string;
  lifetimeDays: string;
}

const list = (s: string) =>
  s
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);

export type JobBody = ReturnType<typeof toBody>;

function toBody(v: Values, questions: DraftQuestion[], fields: FieldDraft = {}) {
  return {
    title: v.title,
    description: v.description,
    categoryId: v.categoryId,
    branchId: v.workMode === 'remote' ? '' : v.branchId,
    employmentType: v.employmentType,
    workMode: v.workMode,
    openings: v.openings || 1,
    salaryMin: v.salaryMin,
    salaryMax: v.salaryMax,
    salaryVisible: v.salaryVisible,
    currency: v.currency,
    minExperienceYears: v.minExperienceYears,
    educationLevel: v.educationLevel,
    requiredSkills: list(v.requiredSkills),
    preferredSkills: list(v.preferredSkills),
    benefits: list(v.benefits),
    remoteCountryCode: v.workMode === 'remote' ? v.remoteCountryCode : '',
    remoteDistrict: v.workMode === 'remote' ? v.remoteDistrict : '',
    lifetimeDays: v.lifetimeDays,
    screeningQuestions: fromDrafts(questions),
    fields,
  };
}

const FIELDS = [
  'title',
  'description',
  'categoryId',
  'branchId',
  'openings',
  'salaryMin',
  'salaryMax',
  'currency',
  'minExperienceYears',
  'lifetimeDays',
] as const;

interface FormProps {
  orgId: string;
  initial?: EmployerJob | undefined;
  submitLabel: string;
  disabled?: boolean | undefined;
  onSubmit: (body: JobBody) => Promise<void>;
}

/**
 * Create or edit a job. Skills and benefits are typed as comma-separated lists.
 * The fields render only once categories and branches have loaded: a native select
 * cannot show a saved choice whose option does not exist yet.
 */
export function JobForm(props: FormProps) {
  const categories = useApi<Category[]>('/taxonomy/job-categories');
  const branches = useApi<Branch[]>(`/orgs/${props.orgId}/branches`);
  const extraFields = useApi<SectorField[]>('/taxonomy/job-fields');
  const error = categories.error ?? branches.error;
  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (!categories.data || !branches.data || (!extraFields.data && !extraFields.error)) {
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  }
  return (
    <JobFormFields
      {...props}
      categories={categories.data}
      branches={branches.data}
      extraFields={extraFields.data ?? []}
    />
  );
}

function JobFormFields({
  initial,
  submitLabel,
  disabled,
  onSubmit,
  categories,
  branches,
  extraFields,
}: FormProps & { categories: Category[]; branches: Branch[]; extraFields: SectorField[] }) {
  const [message, setMessage] = useState<string | null>(null);
  const [extra, setExtra] = useState<FieldDraft>(() =>
    fieldDraft(extraFields, initial?.customFields as Record<string, SectorFieldValue> | undefined),
  );
  const [extraErrors, setExtraErrors] = useState<Record<string, string>>({});
  const [questions, setQuestions] = useState(() => toDrafts(initial?.screeningQuestions));
  const [questionsError, setQuestionsError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setError,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    defaultValues: {
      title: initial?.title ?? '',
      description: initial?.description ?? '',
      categoryId: initial?.category?.id ?? '',
      branchId: initial?.branch?.id ?? '',
      employmentType: initial?.employmentType ?? 'full_time',
      workMode: initial?.workMode ?? 'on_site',
      openings: String(initial?.openings ?? 1),
      salaryMin: initial?.salaryMin?.toString() ?? '',
      salaryMax: initial?.salaryMax?.toString() ?? '',
      salaryVisible: initial?.salaryVisible ?? true,
      currency: initial?.currency ?? '',
      minExperienceYears: initial?.minExperienceYears?.toString() ?? '',
      educationLevel: initial?.educationLevel ?? '',
      requiredSkills: initial?.requiredSkills.map((s) => s.name).join(', ') ?? '',
      preferredSkills: initial?.preferredSkills.map((s) => s.name).join(', ') ?? '',
      benefits: initial?.benefits.join(', ') ?? '',
      remoteCountryCode: initial?.remoteCountryCode ?? '',
      remoteDistrict: initial?.remoteDistrict ?? '',
      lifetimeDays: String(initial?.lifetimeDays ?? JOB_LIFETIME_DAYS.default),
    },
  });
  const workMode = useWatch({ control, name: 'workMode' });
  const branchId = useWatch({ control, name: 'branchId' });
  const remoteCountry = useWatch({ control, name: 'remoteCountryCode' });
  const countries = useMemo(() => countryOptions(), []);
  // Left on "local", the salary is in the currency of the branch's (or remote area's) country.
  const localCurrency = currencyForCountry(
    workMode === 'remote'
      ? remoteCountry || null
      : (branches.find((b) => b.id === branchId)?.location.countryCode ?? null),
  );
  // A job may sit at a branch that was closed since; keep it listed so the form shows it.
  const activeBranches = branches.filter((b) => b.isActive || b.id === initial?.branch?.id);

  const submit = handleSubmit(async (values) => {
    setMessage(null);
    setQuestionsError(null);
    try {
      setExtraErrors({});
      await onSubmit(toBody(values, questions, extra));
    } catch (e) {
      if (e instanceof ApiError) {
        setExtraErrors(
          Object.fromEntries(
            e.fieldErrors
              .filter((f) => f.path.startsWith('fields.'))
              .map((f) => [f.path.slice('fields.'.length), f.message]),
          ),
        );
      }
      const q =
        e instanceof ApiError
          ? e.fieldErrors.find((f) => f.path.startsWith('screeningQuestions'))
          : undefined;
      if (q) {
        const n = Number(q.path.split('.')[1]);
        setQuestionsError(Number.isInteger(n) ? `Question ${n + 1}: ${q.message}` : q.message);
      }
      const rest = applyApiError(e, setError, FIELDS);
      setMessage(q ? null : rest);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-4">
      {message ? <Alert tone="danger">{message}</Alert> : null}
      <fieldset disabled={disabled} className="space-y-4">
        <Field id="job-title" label="Job title" error={errors.title?.message}>
          <Input id="job-title" placeholder="For example: Accountant" {...register('title')} />
        </Field>
        <Field
          id="job-description"
          label="Description"
          hint="What the work is, hours, and who you are looking for."
          error={errors.description?.message}
        >
          <Textarea id="job-description" rows={6} {...register('description')} />
        </Field>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="job-category" label="Category" error={errors.categoryId?.message}>
            <Select id="job-category" {...register('categoryId')}>
              <option value="">Choose...</option>
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="job-type" label="Job type">
            <Select id="job-type" {...register('employmentType')}>
              {EMPLOYMENT_TYPES.map((t) => (
                <option key={t} value={t}>
                  {LABELS.employmentType[t]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="job-mode" label="Where the work happens">
            <Select id="job-mode" {...register('workMode')}>
              {WORK_MODES.map((m) => (
                <option key={m} value={m}>
                  {LABELS.workMode[m]}
                </option>
              ))}
            </Select>
          </Field>
          {workMode === 'remote' ? (
            <>
              <Field
                id="job-remote-country"
                label="Open to people in"
                hint="Anywhere, or only one country (for tax and work permits)."
              >
                <Select id="job-remote-country" {...register('remoteCountryCode')}>
                  <option value="">Anywhere in the world</option>
                  {countries.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field
                id="job-remote"
                label="Only this district or region (optional)"
                hint="Leave empty for the whole country."
              >
                <Input id="job-remote" {...register('remoteDistrict')} />
              </Field>
            </>
          ) : (
            <Field
              id="job-branch"
              label="Branch"
              hint={activeBranches.length ? undefined : 'Add a branch on the Branches tab first.'}
              error={errors.branchId?.message}
            >
              <Select id="job-branch" {...register('branchId')}>
                <option value="">Choose...</option>
                {activeBranches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.isActive ? b.name : `${b.name} (closed)`}
                  </option>
                ))}
              </Select>
            </Field>
          )}
          <Field id="job-currency" label="Currency" error={errors.currency?.message}>
            <Select id="job-currency" {...register('currency')}>
              <option value="">Local ({localCurrency})</option>
              {CURRENCY_CODES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </Select>
          </Field>
          <Field
            id="job-salary-min"
            label="Salary from (per month)"
            error={errors.salaryMin?.message}
          >
            <Input id="job-salary-min" inputMode="numeric" {...register('salaryMin')} />
          </Field>
          <Field id="job-salary-max" label="Up to (per month)" error={errors.salaryMax?.message}>
            <Input id="job-salary-max" inputMode="numeric" {...register('salaryMax')} />
          </Field>
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-primary" {...register('salaryVisible')} />
          Show the salary on the job
        </label>
        <div className="grid gap-4 sm:grid-cols-3">
          <Field
            id="job-experience"
            label="Minimum experience (years)"
            error={errors.minExperienceYears?.message}
          >
            <Input id="job-experience" inputMode="numeric" {...register('minExperienceYears')} />
          </Field>
          <Field id="job-education" label="Minimum education">
            <Select id="job-education" {...register('educationLevel')}>
              <option value="">Not required</option>
              {EDUCATION_LEVELS.filter((l) => l !== 'other').map((l) => (
                <option key={l} value={l}>
                  {LABELS.educationLevel[l]}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="job-openings" label="Openings" error={errors.openings?.message}>
            <Input id="job-openings" inputMode="numeric" {...register('openings')} />
          </Field>
        </div>
        <Field
          id="job-required"
          label="Required skills"
          hint="Separate with commas, for example: Tally, Bookkeeping"
        >
          <Input id="job-required" {...register('requiredSkills')} />
        </Field>
        <Field id="job-preferred" label="Nice-to-have skills">
          <Input id="job-preferred" {...register('preferredSkills')} />
        </Field>
        <Field id="job-benefits" label="Benefits" hint="For example: Lunch, Festival bonus">
          <Input id="job-benefits" {...register('benefits')} />
        </Field>
        <Field
          id="job-lifetime"
          label="Keep the job open for (days)"
          hint={`${JOB_LIFETIME_DAYS.min} to ${JOB_LIFETIME_DAYS.max} days from publishing.`}
          error={errors.lifetimeDays?.message}
        >
          <Input
            id="job-lifetime"
            inputMode="numeric"
            className="sm:w-32"
            {...register('lifetimeDays')}
          />
        </Field>
        {extraFields.length ? (
          <SectorFieldInputs
            fields={extraFields}
            values={extra}
            errors={extraErrors}
            onChange={(key, value) => setExtra((prev) => ({ ...prev, [key]: value }))}
          />
        ) : null}
        <ScreeningEditor value={questions} onChange={setQuestions} error={questionsError} />
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
      </fieldset>
    </form>
  );
}
