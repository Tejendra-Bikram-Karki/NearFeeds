'use client';

import { Icon, sectorIcon } from '@/components/icon';
import {
  BUSINESS_LISTING_RULES as R,
  CURRENCY_CODES,
  currencyForCountry,
  DOCUMENT_RULES,
  isBusinessKind,
} from '@nearfeeds/constants';
import { Alert, Button, Field, Input, Select, Textarea, cn } from '@nearfeeds/ui';
import { useEffect, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { api, ApiError, friendlyError } from '../lib/api-client';
import { applyApiError } from '../lib/forms';
import { shrinkImage } from '../lib/image';
import { type Branch, type BusinessListing, listingImageUrl, type Sector } from '../lib/types';
import { uploadDocument } from '../lib/upload';
import { useApi } from '../lib/use-api';
import { type FieldDraft, SectorFieldInputs, fieldDraft } from './sector-fields';
import { type Spot, SpotPicker, spotInput } from './spot-picker';

interface Values {
  sector: string;
  title: string;
  description: string;
  categoryId: string;
  branchId: string;
  priceMin: string;
  priceMax: string;
  priceUnit: string;
  currency: string;
  discountPercent: string;
  offerCode: string;
  startsAt: string;
  endsAt: string;
  durationDays: string;
  phone: string;
  website: string;
  openingHours: string;
  features: string;
  lifetimeDays: string;
}

const FIELDS = [
  'title',
  'description',
  'categoryId',
  'branchId',
  'priceMin',
  'priceMax',
  'priceUnit',
  'currency',
  'discountPercent',
  'offerCode',
  'startsAt',
  'endsAt',
  'durationDays',
  'phone',
  'website',
  'openingHours',
  'features',
  'lifetimeDays',
] as const;

const UNIT_HINT: Record<string, string> = {
  restaurants: 'per plate',
  stays: 'per night',
  tours: 'per person',
};

/** A date input's value from an ISO string, and back to an ISO date at local midnight. */
const dateValue = (iso: string | null | undefined) => (iso ? iso.slice(0, 10) : '');
const isoDate = (v: string, endOfDay = false) =>
  v ? new Date(`${v}T${endOfDay ? '23:59:59' : '00:00:00'}`).toISOString() : '';

export type ListingBody = Record<string, unknown>;

interface Props {
  orgId: string;
  initial?: BusinessListing | undefined;
  submitLabel: string;
  disabled?: boolean | undefined;
  onSubmit: (body: ListingBody) => Promise<void>;
}

/**
 * Create or edit a place, offer or tour. The sector decides which fields show:
 * offers get a discount and dates, tours a duration and departure, places
 * opening hours.
 */
export function ListingForm(props: Props) {
  const sectors = useApi<Sector[]>('/sectors');
  const branches = useApi<Branch[]>(`/orgs/${props.orgId}/branches`);
  const error = sectors.error ?? branches.error;
  if (error) return <Alert tone="danger">{error.message}</Alert>;
  if (!sectors.data || !branches.data) {
    return <p className="text-sm text-muted-foreground">Loading...</p>;
  }
  const open = sectors.data.filter((s) => isBusinessKind(s.kind));
  if (!open.length && !props.initial) {
    return (
      <Alert>
        No business sectors are open yet. NearFeeds will switch on shops, restaurants, stays, offers
        and tours soon.
      </Alert>
    );
  }
  return <ListingFields {...props} sectors={open} branches={branches.data} />;
}

function ListingFields({
  initial,
  submitLabel,
  disabled,
  onSubmit,
  sectors,
  branches,
}: Omit<Props, 'orgId'> & { sectors: Sector[]; branches: Branch[] }) {
  const [message, setMessage] = useState<string | null>(null);
  const [images, setImages] = useState<string[]>(initial?.imageIds ?? []);
  const [uploading, setUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [categories, setCategories] = useState<{ id: string; name: string }[] | null>(null);
  const [extra, setExtra] = useState<FieldDraft>({});
  const [extraErrors, setExtraErrors] = useState<Record<string, string>>({});
  // The exact spot: null uses the branch address. Saved pins have no coordinates
  // on the client, so they are only sent again when changed.
  const [pinned, setPinned] = useState(Boolean(initial?.spot));
  const [spot, setSpot] = useState<Spot | null>(null);
  const [spotChanged, setSpotChanged] = useState(false);
  const [spotError, setSpotError] = useState<string | null>(null);
  const {
    register,
    handleSubmit,
    control,
    setError,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm<Values>({
    defaultValues: {
      sector: initial?.sector.slug ?? '',
      title: initial?.title ?? '',
      description: initial?.description ?? '',
      categoryId: initial?.category?.id ?? '',
      branchId: initial?.branch?.id ?? (branches.length === 1 ? branches[0]!.id : ''),
      priceMin: initial?.priceMin?.toString() ?? '',
      priceMax: initial?.priceMax?.toString() ?? '',
      priceUnit: initial?.priceUnit ?? '',
      currency: initial?.currency ?? '',
      discountPercent: initial?.discountPercent?.toString() ?? '',
      offerCode: initial?.offerCode ?? '',
      startsAt: dateValue(initial?.startsAt),
      endsAt: dateValue(initial?.endsAt),
      durationDays: initial?.durationDays?.toString() ?? '',
      phone: initial?.phone ?? '',
      website: initial?.website ?? '',
      openingHours: initial?.openingHours ?? '',
      features: initial?.features.join(', ') ?? '',
      lifetimeDays: String(initial?.lifetimeDays ?? 90),
    },
  });
  const sectorSlug = useWatch({ control, name: 'sector' });
  const branchId = useWatch({ control, name: 'branchId' });
  const localCurrency = currencyForCountry(
    branches.find((b) => b.id === branchId)?.location.countryCode ?? null,
  );
  const sector = sectors.find((s) => s.slug === sectorSlug);
  const kind = initial?.kind ?? sector?.kind;
  const extraFields = sector?.fields ?? [];
  const [draftFor, setDraftFor] = useState<string | null>(null);
  // Start the extra fields from what the listing saved, once per sector.
  if (sector && draftFor !== sector.slug) {
    setDraftFor(sector.slug);
    setExtra(
      fieldDraft(
        extraFields,
        initial?.sector.slug === sector.slug ? initial.customFields : undefined,
      ),
    );
    setExtraErrors({});
  }

  useEffect(() => {
    if (!sectorSlug) return;
    let live = true;
    api<{ data: { categories: { id: string; name: string }[] } }>(`/sectors/${sectorSlug}`).then(
      (res) => live && setCategories(res.data.categories),
      () => live && setCategories([]),
    );
    return () => {
      live = false;
    };
  }, [sectorSlug]);

  const activeBranches = branches.filter((b) => b.isActive || b.id === initial?.branch?.id);

  async function addPhotos(files: FileList | null) {
    if (!files?.length) return;
    setPhotoError(null);
    const rules = DOCUMENT_RULES.listing_image;
    const room = R.maxImages - images.length;
    if (room <= 0) {
      setPhotoError(`Add up to ${R.maxImages} photos.`);
      return;
    }
    setUploading(true);
    try {
      for (const file of [...files].slice(0, room)) {
        if (!(rules.contentTypes as readonly string[]).includes(file.type)) {
          throw new Error('Use JPG, PNG or WebP photos.');
        }
        const small = await shrinkImage(file, { w: 1600, h: 1200, mode: 'fit' }, 'listing');
        if (small.size > rules.maxBytes) throw new Error('Each photo must be 6 MB or smaller.');
        const doc = await uploadDocument(small, 'listing_image');
        setImages((cur) => [...cur, doc.id]);
      }
    } catch (e) {
      setPhotoError(friendlyError(e, 'The upload failed. Try again.'));
    } finally {
      setUploading(false);
    }
  }

  const move = (i: number, by: number) =>
    setImages((cur) => {
      const next = [...cur];
      const j = i + by;
      if (j < 0 || j >= next.length) return cur;
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });

  const submit = handleSubmit(async (v) => {
    setMessage(null);
    setExtraErrors({});
    setSpotError(null);
    if (pinned && !spot && !initial?.spot) {
      setSpotError('Tap the map to pin the spot, or choose the branch address.');
      return;
    }
    try {
      await onSubmit({
        sector: v.sector,
        title: v.title,
        description: v.description,
        categoryId: v.categoryId,
        branchId: v.branchId,
        priceMin: v.priceMin,
        priceMax: v.priceMax,
        priceUnit: v.priceUnit,
        currency: v.currency,
        discountPercent: kind === 'offer' ? v.discountPercent : '',
        offerCode: kind === 'offer' ? v.offerCode : '',
        startsAt: kind === 'place' ? '' : isoDate(v.startsAt),
        endsAt: kind === 'place' ? '' : isoDate(v.endsAt, true),
        durationDays: kind === 'tour' ? v.durationDays : '',
        phone: v.phone,
        website: v.website,
        openingHours: kind === 'tour' ? '' : v.openingHours,
        features: v.features
          .split(',')
          .map((x) => x.trim())
          .filter(Boolean),
        imageIds: images,
        lifetimeDays: Number(v.lifetimeDays),
        fields: extra,
        ...(spotChanged ? { location: pinned && spot ? spotInput(spot) : null } : {}),
      });
    } catch (e) {
      const photo =
        e instanceof ApiError ? e.fieldErrors.find((f) => f.path.startsWith('imageIds')) : null;
      if (photo) setPhotoError(photo.message);
      if (e instanceof ApiError) {
        setExtraErrors(
          Object.fromEntries(
            e.fieldErrors
              .filter((f) => f.path.startsWith('fields.'))
              .map((f) => [f.path.slice('fields.'.length), f.message]),
          ),
        );
      }
      const placed =
        e instanceof ApiError &&
        e.fieldErrors.length > 0 &&
        e.fieldErrors.every((f) => f.path.startsWith('fields.'));
      const general = applyApiError(e, setError, FIELDS);
      setMessage(placed ? null : general);
    }
  });

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {message ? <Alert tone="danger">{message}</Alert> : null}
      <fieldset disabled={disabled} className="space-y-5">
        {initial ? null : (
          <div role="radiogroup" aria-label="What are you listing?" className="space-y-2">
            <p className="text-sm font-medium">What are you listing?</p>
            <div className="grid gap-2 sm:grid-cols-3">
              {sectors.map((s) => (
                <label
                  key={s.slug}
                  className={cn(
                    'flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm transition',
                    sectorSlug === s.slug
                      ? 'border-primary bg-primary-soft'
                      : 'border-border hover:border-primary/40',
                  )}
                >
                  <input
                    type="radio"
                    value={s.slug}
                    className="sr-only"
                    {...register('sector', {
                      onChange: () => {
                        setValue('categoryId', '');
                        setCategories(null);
                      },
                    })}
                  />
                  <span aria-hidden className="text-2xl">
                    <Icon name={sectorIcon(s.icon)} />
                  </span>
                  <span className="font-medium">{s.name}</span>
                </label>
              ))}
            </div>
          </div>
        )}

        {sectorSlug ? (
          <>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="listing-title"
                label={kind === 'offer' ? 'Offer headline' : 'Name'}
                error={errors.title?.message}
              >
                <Input
                  id="listing-title"
                  placeholder={
                    kind === 'offer'
                      ? 'For example: 20% off all jackets'
                      : kind === 'tour'
                        ? 'For example: 3-day Chitwan safari'
                        : 'For example: Himalayan Momo House'
                  }
                  {...register('title')}
                />
              </Field>
              <Field id="listing-category" label="Category" error={errors.categoryId?.message}>
                <Select id="listing-category" {...register('categoryId')}>
                  <option value="">{categories ? 'Choose...' : 'Loading...'}</option>
                  {categories?.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </Field>
            </div>
            <Field
              id="listing-description"
              label="Description"
              hint="What you offer, what makes it special, and anything people should know."
              error={errors.description?.message}
            >
              <Textarea id="listing-description" rows={5} {...register('description')} />
            </Field>

            <div className="space-y-2">
              <p className="text-sm font-medium">Photos</p>
              <p className="text-sm text-muted-foreground">
                Up to {R.maxImages}. The first one is the cover.
              </p>
              <ul className="flex flex-wrap gap-2">
                {images.map((id, i) => (
                  <li key={id} className="relative size-24 overflow-hidden rounded-lg border">
                    {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs */}
                    <img src={listingImageUrl(id)} alt="" className="size-full object-cover" />
                    <div className="absolute inset-x-0 bottom-0 flex justify-between bg-black/50 text-xs text-white">
                      <button
                        type="button"
                        aria-label={`Move photo ${i + 1} earlier`}
                        className="px-1.5 py-0.5 disabled:opacity-40"
                        disabled={i === 0}
                        onClick={() => move(i, -1)}
                      >
                        ←
                      </button>
                      <button
                        type="button"
                        aria-label={`Remove photo ${i + 1}`}
                        className="px-1.5 py-0.5"
                        onClick={() => setImages((cur) => cur.filter((x) => x !== id))}
                      >
                        <Icon name="x" />
                      </button>
                      <button
                        type="button"
                        aria-label={`Move photo ${i + 1} later`}
                        className="px-1.5 py-0.5 disabled:opacity-40"
                        disabled={i === images.length - 1}
                        onClick={() => move(i, 1)}
                      >
                        →
                      </button>
                    </div>
                  </li>
                ))}
                {images.length < R.maxImages ? (
                  <li>
                    <label className="flex size-24 cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed text-center text-xs text-muted-foreground hover:border-primary/50">
                      <span aria-hidden className="text-xl">
                        +
                      </span>
                      {uploading ? 'Uploading...' : 'Add photos'}
                      <input
                        type="file"
                        multiple
                        accept={DOCUMENT_RULES.listing_image.contentTypes.join(',')}
                        className="sr-only"
                        disabled={uploading}
                        onChange={(e) => {
                          void addPhotos(e.target.files);
                          e.target.value = '';
                        }}
                      />
                    </label>
                  </li>
                ) : null}
              </ul>
              {photoError ? <p className="text-sm text-danger">{photoError}</p> : null}
            </div>

            <div className="grid gap-4 sm:grid-cols-4">
              <Field id="listing-currency" label="Currency" error={errors.currency?.message}>
                <Select id="listing-currency" {...register('currency')}>
                  <option value="">Local ({localCurrency})</option>
                  {CURRENCY_CODES.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field id="listing-price-min" label="Price from" error={errors.priceMin?.message}>
                <Input id="listing-price-min" inputMode="numeric" {...register('priceMin')} />
              </Field>
              <Field id="listing-price-max" label="Up to" error={errors.priceMax?.message}>
                <Input id="listing-price-max" inputMode="numeric" {...register('priceMax')} />
              </Field>
              <Field id="listing-price-unit" label="Price is" error={errors.priceUnit?.message}>
                <Input
                  id="listing-price-unit"
                  placeholder={UNIT_HINT[sectorSlug] ?? 'per item'}
                  {...register('priceUnit')}
                />
              </Field>
            </div>

            {kind === 'offer' ? (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field
                  id="listing-discount"
                  label="Discount (%)"
                  error={errors.discountPercent?.message}
                >
                  <Input
                    id="listing-discount"
                    inputMode="numeric"
                    {...register('discountPercent')}
                  />
                </Field>
                <Field
                  id="listing-code"
                  label="Promo code (optional)"
                  error={errors.offerCode?.message}
                >
                  <Input id="listing-code" {...register('offerCode')} />
                </Field>
              </div>
            ) : null}

            {kind === 'offer' || kind === 'tour' ? (
              <div className="grid gap-4 sm:grid-cols-3">
                <Field
                  id="listing-starts"
                  label={kind === 'tour' ? 'Next departure' : 'Starts'}
                  error={errors.startsAt?.message}
                >
                  <Input id="listing-starts" type="date" {...register('startsAt')} />
                </Field>
                <Field
                  id="listing-ends"
                  label={kind === 'tour' ? 'Returns' : 'Ends'}
                  hint={kind === 'offer' ? 'The offer comes down after this day.' : undefined}
                  error={errors.endsAt?.message}
                >
                  <Input id="listing-ends" type="date" {...register('endsAt')} />
                </Field>
                {kind === 'tour' ? (
                  <Field
                    id="listing-duration"
                    label="Length (days)"
                    error={errors.durationDays?.message}
                  >
                    <Input
                      id="listing-duration"
                      inputMode="numeric"
                      {...register('durationDays')}
                    />
                  </Field>
                ) : null}
              </div>
            ) : null}

            <div className="grid gap-4 sm:grid-cols-2">
              <Field
                id="listing-branch"
                label="Branch"
                hint={
                  activeBranches.length
                    ? 'Its address is used unless you pin the exact spot below.'
                    : 'Add a branch on the Branches tab first.'
                }
                error={errors.branchId?.message}
              >
                <Select id="listing-branch" {...register('branchId')}>
                  <option value="">Choose a branch...</option>
                  {activeBranches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.isActive ? b.name : `${b.name} (closed)`}
                    </option>
                  ))}
                </Select>
              </Field>
              {kind !== 'tour' ? (
                <Field
                  id="listing-hours"
                  label="Opening hours"
                  hint="For example: Every day 8am to 9pm"
                  error={errors.openingHours?.message}
                >
                  <Input id="listing-hours" {...register('openingHours')} />
                </Field>
              ) : null}
              <Field id="listing-phone" label="Phone" error={errors.phone?.message}>
                <Input id="listing-phone" inputMode="tel" {...register('phone')} />
              </Field>
              <Field id="listing-website" label="Website" error={errors.website?.message}>
                <Input id="listing-website" placeholder="https://" {...register('website')} />
              </Field>
            </div>
            <fieldset className="space-y-3 rounded-xl border border-border p-4">
              <legend className="px-1 text-sm font-semibold">Where customers go</legend>
              <div className="grid gap-2 sm:grid-cols-2">
                {[
                  { on: false, label: 'At the branch address' },
                  { on: true, label: 'Somewhere else: pin it on the map' },
                ].map((o) => (
                  <label
                    key={String(o.on)}
                    className={cn(
                      'flex cursor-pointer items-center gap-2 rounded-lg border p-3 text-sm',
                      pinned === o.on ? 'border-primary bg-primary-soft' : 'border-border',
                    )}
                  >
                    <input
                      type="radio"
                      name="listing-spot"
                      className="accent-primary"
                      checked={pinned === o.on}
                      onChange={() => {
                        setPinned(o.on);
                        setSpotChanged(true);
                        setSpotError(null);
                      }}
                    />
                    {o.label}
                  </label>
                ))}
              </div>
              {pinned ? (
                <>
                  {initial?.spot && !spot ? (
                    <p className="text-sm text-muted-foreground">
                      Pinned at{' '}
                      {[initial.spot.addressLine, initial.spot.municipality, initial.spot.district]
                        .filter(Boolean)
                        .join(', ') || 'a spot on the map'}
                      . Tap the map to move the pin.
                    </p>
                  ) : null}
                  <SpotPicker
                    value={spot}
                    onChange={(next) => {
                      setSpot(next);
                      setSpotChanged(true);
                      setSpotError(null);
                    }}
                  />
                  {spotError ? <p className="text-sm text-danger">{spotError}</p> : null}
                </>
              ) : null}
            </fieldset>
            <Field
              id="listing-features"
              label="Highlights"
              hint="Separate with commas, for example: Free Wi-Fi, Parking, Takeaway"
              error={errors.features?.message}
            >
              <Input id="listing-features" {...register('features')} />
            </Field>
            {extraFields.length ? (
              <section aria-labelledby="listing-extra" className="space-y-3">
                <h3 id="listing-extra" className="text-sm font-semibold">
                  More about it
                </h3>
                <SectorFieldInputs
                  fields={extraFields}
                  values={extra}
                  errors={extraErrors}
                  onChange={(key, value) => setExtra((cur) => ({ ...cur, [key]: value }))}
                />
              </section>
            ) : null}
            {kind !== 'offer' ? (
              <Field
                id="listing-lifetime"
                label="Keep it up for"
                hint="You can publish it again when it ends."
                error={errors.lifetimeDays?.message}
              >
                <Select id="listing-lifetime" className="sm:w-48" {...register('lifetimeDays')}>
                  {R.lifetimes.map((d) => (
                    <option key={d} value={d}>
                      {d === 365 ? 'A year' : `${d} days`}
                    </option>
                  ))}
                </Select>
              </Field>
            ) : null}
            <Button type="submit" disabled={isSubmitting || uploading}>
              {submitLabel}
            </Button>
          </>
        ) : null}
      </fieldset>
    </form>
  );
}
