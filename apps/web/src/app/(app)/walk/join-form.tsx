'use client';

import {
  WALK_LABELS,
  WALK_PACES,
  WALK_PURPOSES,
  WALK_RULES,
  WALK_SAFETY_TIPS,
  WALK_TIMES,
} from '@nearfeeds/constants';
import { Alert, Button, Card, cn, Field, Input, Textarea } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { devicePosition, nameArea, placeLabel } from '@/lib/geo';
import type { Place } from '@/lib/types';
import { PlaceSearch } from '@/components/place-search';
import type { WalkProfile } from './types';

type Area = { lat: number; lng: number; label: string; countryCode?: string | null };

/** Toggle chips for a multi-choice list (pace, times, purposes). */
function Chips<T extends string>({
  legend,
  options,
  labels,
  value,
  onChange,
  error,
}: {
  legend: string;
  options: readonly T[];
  labels: Record<T, string>;
  value: T[];
  onChange: (v: T[]) => void;
  error?: string | undefined;
}) {
  return (
    <fieldset>
      <legend className="mb-2 text-sm font-medium">{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((o) => {
          const on = value.includes(o);
          return (
            <button
              key={o}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? value.filter((v) => v !== o) : [...value, o])}
              className={cn(
                'rounded-full border px-3 py-1.5 text-sm transition',
                on
                  ? 'border-primary bg-primary-soft text-primary'
                  : 'border-border bg-surface text-muted-foreground hover:border-primary/40 hover:text-foreground',
              )}
            >
              {labels[o]}
            </button>
          );
        })}
      </div>
      {error ? <p className="mt-1 text-sm text-danger">{error}</p> : null}
    </fieldset>
  );
}

/** Join Walk Together, or edit a walk profile. */
export function JoinForm({
  initial,
  onSaved,
  onCancel,
}: {
  initial: WalkProfile | null;
  onSaved: (message: string) => void;
  onCancel?: (() => void) | undefined;
}) {
  const [birthDate, setBirthDate] = useState(initial?.birthDate ?? '');
  const [bio, setBio] = useState(initial?.bio ?? '');
  const [paces, setPaces] = useState(initial?.paces ?? []);
  const [times, setTimes] = useState(initial?.times ?? []);
  const [purposes, setPurposes] = useState(initial?.purposes ?? []);
  const [area, setArea] = useState<Area | null>(null);
  const [safety, setSafety] = useState(false);
  const [locating, setLocating] = useState(false);
  const [pending, setPending] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);

  const pickPlace = (p: Place) =>
    setArea({ lat: p.lat, lng: p.lng, label: placeLabel(p), countryCode: p.countryCode });

  const locate = async () => {
    setFormError(null);
    setLocating(true);
    try {
      const pos = await devicePosition();
      const names = await nameArea(pos.lat, pos.lng);
      setArea({
        lat: pos.lat,
        lng: pos.lng,
        label:
          [names.municipality ?? names.district, names.province].filter(Boolean).join(', ') ||
          'Near me',
        countryCode: names.countryCode,
      });
    } catch (e) {
      setFormError(`${(e as Error).message} Search for your area instead.`);
    } finally {
      setLocating(false);
    }
  };

  const submit = async () => {
    setFormError(null);
    setErrors({});
    if (!area) {
      setErrors({
        area: initial ? 'Choose your area again to save changes.' : 'Choose the area you walk in.',
      });
      return;
    }
    setPending(true);
    try {
      await api('/walk/me', {
        method: 'PUT',
        body: {
          birthDate,
          bio,
          paces,
          times,
          purposes,
          area: { ...area, countryCode: area.countryCode ?? '' },
          safetyAccepted: safety,
        },
      });
      onSaved(
        initial ? 'Walk profile saved.' : 'Welcome to Walk Together! Here are walkers near you.',
      );
    } catch (e) {
      if (e instanceof ApiError) {
        const map: Record<string, string> = {};
        for (const f of e.fieldErrors) map[f.path.split('.')[0]!] = f.message;
        setErrors(map);
        if (!e.fieldErrors.length) setFormError(e.message);
      } else setFormError('Could not save. Try again.');
    } finally {
      setPending(false);
    }
  };

  return (
    <Card title={initial ? 'Edit your walk profile' : 'Join Walk Together'}>
      <div className="space-y-5">
        {formError ? <Alert tone="danger">{formError}</Alert> : null}
        <Field
          id="walk-birth"
          label="Date of birth"
          hint={`Only used to check you are ${WALK_RULES.minAge} or over. Others see an age range, never this date.`}
          error={errors['birthDate']}
        >
          <Input
            id="walk-birth"
            type="date"
            value={birthDate}
            onChange={(e) => setBirthDate(e.target.value)}
          />
        </Field>

        <div>
          <div className="grid gap-3 sm:grid-cols-[1fr_auto] sm:items-end">
            <PlaceSearch
              id="walk-area"
              label="Where do you usually walk?"
              showLabel
              onPick={pickPlace}
            />
            <Button variant="outline" onClick={() => void locate()} disabled={locating}>
              {locating ? 'Locating…' : '📍 Use my location'}
            </Button>
          </div>
          <p className="mt-1.5 text-sm text-muted-foreground">
            {area ? (
              <>
                Others will see: <strong className="text-foreground">{area.label}</strong>. Your
                position is rounded to about 1 km and never shown.
              </>
            ) : initial ? (
              <>Current area: {initial.areaLabel}. Choose it again to save changes.</>
            ) : (
              'Your position is rounded to about 1 km and never shown to anyone.'
            )}
          </p>
          {errors['area'] ? <p className="mt-1 text-sm text-danger">{errors['area']}</p> : null}
        </div>

        <Chips
          legend="Your pace"
          options={WALK_PACES}
          labels={WALK_LABELS.pace}
          value={paces as (typeof WALK_PACES)[number][]}
          onChange={setPaces}
          error={errors['paces']}
        />
        <Chips
          legend="When you like to walk"
          options={WALK_TIMES}
          labels={WALK_LABELS.time}
          value={times as (typeof WALK_TIMES)[number][]}
          onChange={setTimes}
          error={errors['times']}
        />
        <Chips
          legend="Looking for (optional)"
          options={WALK_PURPOSES}
          labels={WALK_LABELS.purpose}
          value={purposes as (typeof WALK_PURPOSES)[number][]}
          onChange={setPurposes}
        />
        <Field
          id="walk-bio"
          label="A line about you (optional)"
          hint="No phone numbers or addresses: share those only once you trust someone."
          error={errors['bio']}
        >
          <Textarea
            id="walk-bio"
            rows={3}
            maxLength={WALK_RULES.bioMax}
            value={bio}
            onChange={(e) => setBio(e.target.value)}
          />
        </Field>

        <div className="rounded-2xl border border-border bg-muted/50 p-4">
          <p className="text-sm font-medium">Before you walk with someone new</p>
          <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-muted-foreground">
            {WALK_SAFETY_TIPS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
          <label className="mt-3 flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-0.5 size-4 accent-primary"
              checked={safety}
              onChange={(e) => setSafety(e.target.checked)}
            />
            I am {WALK_RULES.minAge} or over and I have read these safety tips.
          </label>
          {errors['safetyAccepted'] ? (
            <p className="mt-1 text-sm text-danger">{errors['safetyAccepted']}</p>
          ) : null}
        </div>

        <div className="flex gap-2">
          <Button onClick={() => void submit()} disabled={pending || !safety}>
            {initial ? 'Save' : 'Join Walk Together'}
          </Button>
          {onCancel ? (
            <Button variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          ) : null}
        </div>
      </div>
    </Card>
  );
}
