'use client';

import { Icon } from '@/components/icon';
import {
  CHOICE_FIELD_TYPES,
  EVENT_FACILITY_SUGGESTIONS,
  EVENT_RULES as R,
  EVENT_TYPE_ICON,
  EVENT_TYPE_LABELS,
  EVENT_TYPES,
  type EventType,
  type SectorField,
  SECTOR_FIELD_TYPE_LABELS,
  type SectorFieldType,
  toMajor,
  toMinor,
} from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input, Select, Textarea, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { type FormEvent, useState } from 'react';
import { ApiError, api } from '../lib/api-client';
import type { ManagedEvent } from '../lib/events';
import { browserTimeZone, defaultCurrency } from '../lib/geo';
import { shrinkImage } from '../lib/image';
import type { MyOrganization } from '../lib/types';
import { uploadDocument } from '../lib/upload';
import { useApi } from '../lib/use-api';
import { type Spot, SpotPicker } from './spot-picker';

const QUESTION_TYPES: SectorFieldType[] = [
  'text',
  'long_text',
  'number',
  'yes_no',
  'choice',
  'multi_choice',
  'date',
  'email',
  'phone',
  'link',
];
const CURRENCIES = ['NPR', 'INR', 'USD', 'EUR', 'GBP', 'AUD'];

interface Question {
  key: string;
  label: string;
  type: SectorFieldType;
  required: boolean;
  options: string;
}

/** "2026-12-27T10:00" in the browser's time zone, for a datetime-local input. */
function localInput(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const keyFor = (label: string, taken: Set<string>) => {
  const base =
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
      .replace(/^([^a-z])/, 'q_$1')
      .slice(0, 30) || 'question';
  let key = base.length >= 2 ? base : `q_${base}`;
  for (let i = 2; taken.has(key); i++) key = `${base.slice(0, 36)}_${i}`;
  return key;
};

const chip = (on: boolean) =>
  cn(
    'rounded-full border px-3 py-1.5 text-sm font-medium transition',
    on
      ? 'border-transparent bg-primary text-primary-foreground shadow-sm'
      : 'border-border hover:border-primary/40 hover:bg-primary/5',
  );

/**
 * Create or edit an event: what it is, the poster, when and where, the fee,
 * facilities, rules, the team, and the questions on the sign-up form.
 */
export function EventForm({ initial }: { initial?: ManagedEvent }) {
  const router = useRouter();
  const orgs = useApi<MyOrganization[]>('/me/organizations');
  const [hostOrg, setHostOrg] = useState(initial?.organizationId ?? '');
  const [type, setType] = useState<EventType>(initial?.type ?? 'meetup');
  const [title, setTitle] = useState(initial?.title ?? '');
  const [description, setDescription] = useState(initial?.description ?? '');
  const [audience, setAudience] = useState(initial?.audience ?? '');
  const [posterId, setPosterId] = useState(initial?.posterDocumentId ?? '');
  const [posterPreview, setPosterPreview] = useState<string | null>(initial?.posterUrl ?? null);
  const [uploading, setUploading] = useState(false);
  const [startsAt, setStartsAt] = useState(localInput(initial?.startsAt));
  const [endsAt, setEndsAt] = useState(localInput(initial?.endsAt));
  const [venueName, setVenueName] = useState(initial?.venueName ?? '');
  const [spot, setSpot] = useState<Spot | null>(
    initial
      ? {
          lat: initial.pin.lat,
          lng: initial.pin.lng,
          addressLine: initial.addressLine ?? '',
          area: initial.areaLabel,
          names: {
            municipality: null,
            district: null,
            province: null,
            countryCode: initial.countryCode,
          },
        }
      : null,
  );
  const [currency, setCurrency] = useState(initial?.currency ?? defaultCurrency());
  const [currencyPicked, setCurrencyPicked] = useState(Boolean(initial));
  const [fee, setFee] = useState(
    initial ? String(toMajor(initial.entryFeeMinor, initial.currency)) : '0',
  );
  const [feeNote, setFeeNote] = useState(initial?.feeNote ?? '');
  const [capacity, setCapacity] = useState(initial?.capacity ? String(initial.capacity) : '');
  const [facilities, setFacilities] = useState<string[]>(initial?.facilities ?? []);
  const [customFacility, setCustomFacility] = useState('');
  const [rules, setRules] = useState(initial?.rules ?? '');
  const [team, setTeam] = useState<{ name: string; role: string }[]>(
    initial?.team.map((t) => ({ name: t.name, role: t.role ?? '' })) ?? [],
  );
  const [contactPhone, setContactPhone] = useState(initial?.contactPhone ?? '');
  const [contactEmail, setContactEmail] = useState(initial?.contactEmail ?? '');
  const [questions, setQuestions] = useState<Question[]>(
    initial?.formFields.map((f) => ({
      key: f.key,
      label: f.label,
      type: f.type,
      required: f.required,
      options: f.options.join(', '),
    })) ?? [],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState<null | 'draft' | 'submit'>(null);

  const managed = (orgs.data ?? []).filter(
    (o) => o.status === 'active' && o.roles.some((r) => ['owner', 'org_admin'].includes(r.key)),
  );

  const pickPoster = async (file: File | undefined) => {
    if (!file) return;
    setUploading(true);
    setErrors((e) => ({ ...e, posterDocumentId: '' }));
    try {
      const small = await shrinkImage(file, { w: 1600, h: 1600, mode: 'fit' }, 'poster');
      const doc = await uploadDocument(small, 'event_poster');
      setPosterId(doc.id);
      setPosterPreview(URL.createObjectURL(small));
    } catch (e) {
      setErrors((x) => ({
        ...x,
        posterDocumentId: e instanceof Error ? e.message : 'The poster did not upload.',
      }));
    } finally {
      setUploading(false);
    }
  };

  const formFields = (): SectorField[] =>
    questions
      .filter((q) => q.label.trim())
      .map((q) => ({
        key: q.key,
        label: q.label.trim(),
        type: q.type,
        required: q.required,
        options: CHOICE_FIELD_TYPES.includes(q.type)
          ? q.options
              .split(',')
              .map((o) => o.trim())
              .filter(Boolean)
          : [],
        help: null,
        showOnCard: false,
      }));

  const save = async (e: FormEvent | null, then: 'draft' | 'submit') => {
    e?.preventDefault();
    setErrors({});
    setFormError(null);
    if (!spot) {
      setErrors({ place: 'Pin the venue on the map.' });
      setFormError('Pin the venue on the map.');
      return;
    }
    if (!startsAt || !endsAt) {
      setErrors({ startsAt: 'Choose when it starts and ends.' });
      setFormError('Choose when it starts and ends.');
      return;
    }
    setSaving(then);
    const body = {
      type,
      title,
      description,
      audience,
      team: team.filter((t) => t.name.trim()),
      venueName,
      addressLine: spot.addressLine,
      place: {
        lat: spot.lat,
        lng: spot.lng,
        label: spot.area || venueName || 'Pinned on the map',
        countryCode: spot.names.countryCode ?? '',
      },
      startsAt: new Date(startsAt).toISOString(),
      endsAt: new Date(endsAt).toISOString(),
      timezone: initial?.timezone ?? browserTimeZone() ?? 'Asia/Kathmandu',
      entryFeeMinor: toMinor(Number(fee) || 0, currency),
      currency,
      feeNote,
      capacity,
      facilities,
      rules,
      contactPhone,
      contactEmail,
      posterDocumentId: posterId,
      organizationId: hostOrg,
      formFields: formFields(),
    };
    try {
      const saved = initial
        ? await api<{ data: ManagedEvent }>(`/events/${initial.id}`, { method: 'PUT', body })
        : await api<{ data: ManagedEvent }>('/events', { body });
      const id = saved.data.id;
      if (then === 'submit' && ['draft', 'rejected'].includes(saved.data.status)) {
        await api(`/events/${id}/submit`, { method: 'POST' });
      }
      router.push(`/my-events/${id}` as Route);
    } catch (err) {
      setSaving(null);
      if (err instanceof ApiError) {
        setErrors(
          Object.fromEntries(
            err.fieldErrors.map((f) => [f.path.split('.')[0] ?? f.path, f.message]),
          ),
        );
        setFormError(err.message);
      } else setFormError('Could not save the event. Try again.');
    }
  };

  const toggleFacility = (f: string) =>
    setFacilities((cur) => (cur.includes(f) ? cur.filter((x) => x !== f) : [...cur, f]));

  return (
    <form onSubmit={(e) => void save(e, 'submit')} className="space-y-6">
      <Card title="What is it?" description="People see this first.">
        <div className="space-y-4">
          {managed.length ? (
            <Field
              id="ev-host"
              label="Hosted by"
              hint="Events hosted by a Business Verified organization go live without waiting for review."
            >
              <Select id="ev-host" value={hostOrg} onChange={(e) => setHostOrg(e.target.value)}>
                <option value="">Myself</option>
                {managed.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                    {o.verification === 'verified' ? ' (verified)' : ''}
                  </option>
                ))}
              </Select>
            </Field>
          ) : null}
          <div>
            <p className="mb-2 text-sm font-medium">Kind of event</p>
            <div role="group" aria-label="Kind of event" className="flex flex-wrap gap-2">
              {EVENT_TYPES.map((t) => (
                <button
                  key={t}
                  type="button"
                  aria-pressed={type === t}
                  className={chip(type === t)}
                  onClick={() => setType(t)}
                >
                  <Icon name={EVENT_TYPE_ICON[t]} /> {EVENT_TYPE_LABELS[t]}
                </button>
              ))}
            </div>
          </div>
          <Field id="ev-title" label="Event topic" error={errors['title']}>
            <Input
              id="ev-title"
              required
              maxLength={R.titleMax}
              placeholder="For example: Kathmandu Climate Hackathon 2027"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field id="ev-desc" label="Description" error={errors['description']}>
            <Textarea
              id="ev-desc"
              required
              rows={6}
              maxLength={R.descriptionMax}
              placeholder="What will happen, the schedule, prizes, what to bring..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          </Field>
          <Field
            id="ev-audience"
            label="Potential participants (optional)"
            hint="Who should come: students, families, beginners, teams of four..."
            error={errors['audience']}
          >
            <Textarea
              id="ev-audience"
              rows={2}
              maxLength={R.audienceMax}
              value={audience}
              onChange={(e) => setAudience(e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card title="Poster" description="A JPG, PNG or WebP image. Portrait or landscape both work.">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex aspect-[4/3] w-48 items-center justify-center overflow-hidden rounded-xl border border-dashed border-border bg-muted">
            {posterPreview ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={posterPreview} alt="Poster preview" className="size-full object-cover" />
            ) : (
              <span aria-hidden className="text-4xl">
                <Icon name={EVENT_TYPE_ICON[type]} />
              </span>
            )}
          </div>
          <div className="space-y-2">
            <label
              className={cn(
                'inline-flex h-10 cursor-pointer items-center rounded-lg border border-border bg-surface px-4 text-sm font-medium hover:border-primary/40',
                uploading && 'opacity-50',
              )}
            >
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                disabled={uploading}
                onChange={(e) => void pickPoster(e.target.files?.[0])}
              />
              {uploading ? 'Uploading...' : posterId ? 'Change poster' : 'Upload poster'}
            </label>
            {posterId ? (
              <button
                type="button"
                className="block text-sm text-muted-foreground hover:underline"
                onClick={() => {
                  setPosterId('');
                  setPosterPreview(null);
                }}
              >
                Remove poster
              </button>
            ) : null}
            {errors['posterDocumentId'] ? (
              <p className="text-sm text-danger">{errors['posterDocumentId']}</p>
            ) : null}
          </div>
        </div>
      </Card>

      <Card title="When and where">
        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="ev-start" label="Starts" error={errors['startsAt']}>
              <Input
                id="ev-start"
                type="datetime-local"
                required
                value={startsAt}
                onChange={(e) => {
                  setStartsAt(e.target.value);
                  if (!endsAt && e.target.value) {
                    const d = new Date(e.target.value);
                    d.setHours(d.getHours() + 3);
                    setEndsAt(localInput(d.toISOString()));
                  }
                }}
              />
            </Field>
            <Field id="ev-end" label="Ends" error={errors['endsAt']}>
              <Input
                id="ev-end"
                type="datetime-local"
                required
                value={endsAt}
                onChange={(e) => setEndsAt(e.target.value)}
              />
            </Field>
          </div>
          <Field id="ev-venue" label="Venue name" error={errors['venueName']}>
            <Input
              id="ev-venue"
              required
              maxLength={R.venueMax}
              placeholder="For example: Nepal Academy Hall"
              value={venueName}
              onChange={(e) => setVenueName(e.target.value)}
            />
          </Field>
          <div>
            <p className="mb-2 text-sm font-medium">Event place</p>
            <SpotPicker
              value={spot}
              onChange={(next) => {
                setSpot(next);
                // Until the host picks a currency, follow the venue's country.
                const country = next?.names.countryCode;
                if (!currencyPicked && country) setCurrency(defaultCurrency(country));
              }}
              hint="Tap the map where the venue is. People nearby find the event from this pin and get directions to it."
            />
            {errors['place'] ? <p className="mt-1 text-sm text-danger">{errors['place']}</p> : null}
          </div>
        </div>
      </Card>

      <Card title="Entry and places">
        <div className="grid gap-4 sm:grid-cols-[8rem_1fr_1fr]">
          <Field id="ev-cur" label="Currency">
            <Select
              id="ev-cur"
              value={currency}
              onChange={(e) => {
                setCurrency(e.target.value);
                setCurrencyPicked(true);
              }}
            >
              {[...new Set([currency, ...CURRENCIES])].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
          </Field>
          <Field
            id="ev-fee"
            label="Entry fee"
            hint="0 for a free event."
            error={errors['entryFeeMinor']}
          >
            <Input
              id="ev-fee"
              type="number"
              min={0}
              step="any"
              inputMode="decimal"
              value={fee}
              onChange={(e) => setFee(e.target.value)}
            />
          </Field>
          <Field
            id="ev-cap"
            label="Places (optional)"
            hint="Joining stops when it is full."
            error={errors['capacity']}
          >
            <Input
              id="ev-cap"
              type="number"
              min={1}
              inputMode="numeric"
              value={capacity}
              onChange={(e) => setCapacity(e.target.value)}
            />
          </Field>
          <Field
            id="ev-feenote"
            label="About the fee (optional)"
            className="sm:col-span-3"
            hint="For example: Pay at the door. Students half price."
            error={errors['feeNote']}
          >
            <Input
              id="ev-feenote"
              maxLength={R.feeNoteMax}
              value={feeNote}
              onChange={(e) => setFeeNote(e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card title="Facilities" description="Tick what people get, or add your own.">
        <div className="flex flex-wrap gap-2">
          {[...new Set([...EVENT_FACILITY_SUGGESTIONS, ...facilities])].map((f) => (
            <button
              key={f}
              type="button"
              aria-pressed={facilities.includes(f)}
              className={chip(facilities.includes(f))}
              onClick={() => toggleFacility(f)}
            >
              {facilities.includes(f) ? '✓ ' : ''}
              {f}
            </button>
          ))}
        </div>
        <div className="mt-3 flex gap-2">
          <label htmlFor="ev-fac" className="sr-only">
            Another facility
          </label>
          <Input
            id="ev-fac"
            placeholder="Another facility, for example Shuttle bus"
            maxLength={R.facilityMax}
            value={customFacility}
            onChange={(e) => setCustomFacility(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                if (customFacility.trim()) toggleFacility(customFacility.trim());
                setCustomFacility('');
              }
            }}
          />
          <Button
            variant="outline"
            onClick={() => {
              if (customFacility.trim() && !facilities.includes(customFacility.trim())) {
                toggleFacility(customFacility.trim());
              }
              setCustomFacility('');
            }}
          >
            Add
          </Button>
        </div>
      </Card>

      <Card title="Rules for participants (optional)">
        <Field id="ev-rules" label="Participant regulations" error={errors['rules']}>
          <Textarea
            id="ev-rules"
            rows={4}
            maxLength={R.rulesMax}
            placeholder="Age limits, team sizes, dress code, what is not allowed..."
            value={rules}
            onChange={(e) => setRules(e.target.value)}
          />
        </Field>
      </Card>

      <Card
        title="Team members (optional)"
        description="The people running the event, shown on its page."
      >
        <ul className="space-y-2">
          {team.map((t, i) => (
            <li key={i} className="grid gap-2 sm:grid-cols-[1fr_1fr_auto]">
              <Input
                aria-label={`Team member ${i + 1} name`}
                placeholder="Name"
                value={t.name}
                onChange={(e) =>
                  setTeam((cur) =>
                    cur.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)),
                  )
                }
              />
              <Input
                aria-label={`Team member ${i + 1} role`}
                placeholder="Role, for example Judge"
                value={t.role}
                onChange={(e) =>
                  setTeam((cur) =>
                    cur.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)),
                  )
                }
              />
              <Button
                variant="ghost"
                onClick={() => setTeam((cur) => cur.filter((_, j) => j !== i))}
              >
                Remove
              </Button>
            </li>
          ))}
        </ul>
        {team.length < R.maxTeam ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() => setTeam((cur) => [...cur, { name: '', role: '' }])}
          >
            + Add team member
          </Button>
        ) : null}
        {errors['team'] ? <p className="mt-1 text-sm text-danger">{errors['team']}</p> : null}
      </Card>

      <Card title="Contact (optional)" description="Shown on the event page for questions.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id="ev-phone" label="Phone" error={errors['contactPhone']}>
            <Input
              id="ev-phone"
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
            />
          </Field>
          <Field id="ev-email" label="Email" error={errors['contactEmail']}>
            <Input
              id="ev-email"
              type="email"
              value={contactEmail}
              onChange={(e) => setContactEmail(e.target.value)}
            />
          </Field>
        </div>
      </Card>

      <Card
        title="Sign-up form"
        description="When someone taps Joining or Interested, a form asks their name, phone and email. Add any other questions you need. You can export every answer to Excel."
      >
        <ul className="space-y-3">
          {questions.map((q, i) => (
            <li key={q.key} className="space-y-2 rounded-xl border border-border p-3">
              <div className="grid gap-2 sm:grid-cols-[1fr_12rem]">
                <Input
                  aria-label={`Question ${i + 1}`}
                  placeholder="Question, for example Team name"
                  maxLength={60}
                  value={q.label}
                  onChange={(e) =>
                    setQuestions((cur) =>
                      cur.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)),
                    )
                  }
                />
                <Select
                  aria-label={`Answer type for question ${i + 1}`}
                  value={q.type}
                  onChange={(e) =>
                    setQuestions((cur) =>
                      cur.map((x, j) =>
                        j === i ? { ...x, type: e.target.value as SectorFieldType } : x,
                      ),
                    )
                  }
                >
                  {QUESTION_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {SECTOR_FIELD_TYPE_LABELS[t]}
                    </option>
                  ))}
                </Select>
              </div>
              {CHOICE_FIELD_TYPES.includes(q.type) ? (
                <Input
                  aria-label={`Choices for question ${i + 1}`}
                  placeholder="Choices, separated by commas: S, M, L, XL"
                  value={q.options}
                  onChange={(e) =>
                    setQuestions((cur) =>
                      cur.map((x, j) => (j === i ? { ...x, options: e.target.value } : x)),
                    )
                  }
                />
              ) : null}
              <div className="flex items-center justify-between">
                <label className="flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="size-4 accent-primary"
                    checked={q.required}
                    onChange={(e) =>
                      setQuestions((cur) =>
                        cur.map((x, j) => (j === i ? { ...x, required: e.target.checked } : x)),
                      )
                    }
                  />
                  Required
                </label>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setQuestions((cur) => cur.filter((_, j) => j !== i))}
                >
                  Remove
                </Button>
              </div>
            </li>
          ))}
        </ul>
        {errors['formFields'] ? (
          <p className="mt-1 text-sm text-danger">{errors['formFields']}</p>
        ) : null}
        {questions.length < R.maxFormFields ? (
          <Button
            variant="outline"
            size="sm"
            className="mt-3"
            onClick={() =>
              setQuestions((cur) => [
                ...cur,
                {
                  key: keyFor(`question ${cur.length + 1}`, new Set(cur.map((x) => x.key))),
                  label: '',
                  type: 'text',
                  required: false,
                  options: '',
                },
              ])
            }
          >
            + Add a question
          </Button>
        ) : null}
      </Card>

      {formError ? <Alert tone="danger">{formError}</Alert> : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button
          variant="outline"
          disabled={saving !== null}
          onClick={() => void save(null, 'draft')}
        >
          {saving === 'draft' ? 'Saving...' : initial ? 'Save changes' : 'Save as draft'}
        </Button>
        {!initial || ['draft', 'rejected'].includes(initial.status) ? (
          <Button type="submit" disabled={saving !== null || uploading}>
            {saving === 'submit' ? 'Submitting...' : 'Save and submit'}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
