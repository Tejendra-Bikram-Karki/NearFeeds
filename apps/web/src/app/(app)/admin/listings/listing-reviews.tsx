'use client';

import { BUSINESS_KIND_LABELS } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Textarea, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { VerificationBadge } from '../../../../components/verification-badge';
import { ApiError, api } from '../../../../lib/api-client';
import {
  type BusinessListing,
  areaName,
  formatPrice,
  listingImageUrl,
} from '../../../../lib/types';
import { useApi } from '../../../../lib/use-api';
import { useAdminOverview } from '../admin-shell';

type ReviewListing = BusinessListing & {
  organization: { id: string; name: string; slug: string; verification: string };
};
type Status = 'pending_approval' | 'published' | 'rejected';

const TABS: { status: Status; label: string; empty: string }[] = [
  { status: 'pending_approval', label: 'Waiting', empty: 'No listings are waiting for approval.' },
  { status: 'published', label: 'Live', empty: 'No live listings match.' },
  { status: 'rejected', label: 'Declined', empty: 'No declined listings match.' },
];

const day = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString('en-GB') : '');

/** Review places, offers and tours from businesses without the verified badge. */
export function ListingReviews() {
  const params = useSearchParams();
  const router = useRouter();
  const status = (TABS.find((t) => t.status === params.get('status'))?.status ??
    'pending_approval') as Status;
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const listings = useApi<ReviewListing[]>(
    `/admin/listings?status=${status}${query ? `&q=${encodeURIComponent(query)}` : ''}`,
  );
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const tab = TABS.find((t) => t.status === status)!;

  const done = (text: string) => {
    setMessage({ tone: 'success', text });
    listings.reload();
    overview.reload();
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div
          role="tablist"
          aria-label="Listing status"
          className="flex gap-1 rounded-lg bg-muted p-1"
        >
          {TABS.map((t) => (
            <button
              key={t.status}
              role="tab"
              type="button"
              aria-selected={t.status === status}
              onClick={() => {
                setMessage(null);
                router.replace(`/admin/listings?status=${t.status}` as Route);
              }}
              className={cn(
                'rounded-md px-3 py-1.5 text-sm font-medium',
                t.status === status
                  ? 'bg-surface text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
              {t.status === 'pending_approval' && overview.data.listings?.pending
                ? ` (${overview.data.listings.pending})`
                : ''}
            </button>
          ))}
        </div>
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(q.trim());
          }}
        >
          <Input
            aria-label="Search listings"
            placeholder="Name or business"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" variant="outline">
            Search
          </Button>
        </form>
      </div>
      {status === 'pending_approval' ? (
        <p className="text-sm text-muted-foreground">
          Shops, restaurants, stays, offers and tours from businesses without the Business Verified
          badge wait here. Check the business is real, the photos are its own and the prices are
          clear.
        </p>
      ) : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {listings.error ? <Alert tone="danger">{listings.error.message}</Alert> : null}
      {!listings.data && !listings.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {listings.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">{tab.empty}</p>
        </Card>
      ) : null}
      <ul className="space-y-4">
        {listings.data?.map((l) => (
          <li key={l.id}>
            <ReviewCard
              listing={l}
              onDone={done}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReviewCard({
  listing: l,
  onDone,
  onError,
}: {
  listing: ReviewListing;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [declining, setDeclining] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const price = formatPrice(l.priceMin, l.priceMax, l.priceUnit, l.currency);
  const live = l.status === 'published';

  const decide = async (decision: 'approved' | 'rejected') => {
    setPending(true);
    try {
      await api(`/admin/listings/${l.id}/decision`, {
        body: { decision, reason: decision === 'rejected' ? reason : undefined },
      });
      onDone(
        decision === 'approved'
          ? `"${l.title}" is approved and now live.`
          : live
            ? `"${l.title}" was taken down. The business sees your reason.`
            : `"${l.title}" was declined. The business sees your reason.`,
      );
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not save the decision.');
      setPending(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">{l.title}</h3>
          <p className="flex flex-wrap items-center gap-2 text-sm">
            <Link href={`/companies/${l.organization.slug}` as Route} className="hover:underline">
              {l.organization.name}
            </Link>
            <VerificationBadge
              status={
                l.organization.verification as 'unverified' | 'pending' | 'verified' | 'rejected'
              }
            />
          </p>
          <p className="text-sm text-muted-foreground">
            {l.sector.name} · {BUSINESS_KIND_LABELS[l.kind]}
            {l.category ? ` · ${l.category.name}` : ''}
            {l.branch ? ` · ${areaName(l.branch.location)}` : ''}
            {price ? ` · ${price}` : ''}
            {l.discountPercent ? ` · ${l.discountPercent}% off` : ''}
          </p>
          <p className="text-xs text-muted-foreground">
            {live
              ? `Live since ${day(l.publishedAt)} · until ${day(l.expiresAt)}`
              : `Updated ${day(l.updatedAt)}`}
            {l.endsAt ? ` · ends ${day(l.endsAt)}` : ''}
          </p>
        </div>
        {l.status === 'rejected' ? <Badge tone="danger">Declined</Badge> : null}
        {live ? <Badge tone="success">Live</Badge> : null}
        {l.status === 'pending_approval' ? <Badge tone="warning">Waiting</Badge> : null}
      </div>

      {l.imageIds.length ? (
        <ul aria-label="Photos" className="mt-3 flex flex-wrap gap-2">
          {l.imageIds.map((id) => (
            <li key={id} className="size-20 overflow-hidden rounded-lg border">
              {/* eslint-disable-next-line @next/next/no-img-element -- signed storage URLs */}
              <img src={listingImageUrl(id)} alt="" className="size-full object-cover" />
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-3 text-sm whitespace-pre-line">{l.description}</p>
      {l.moderationReason ? (
        <p className="mt-3 rounded-md bg-danger-soft p-3 text-sm text-danger">
          Reason given: {l.moderationReason}
        </p>
      ) : null}
      {live ? (
        <Link
          href={`/explore/${l.sector.slug}/${l.id}` as Route}
          className="mt-2 inline-block text-sm text-primary hover:underline"
        >
          Open the public page
        </Link>
      ) : null}

      {l.status !== 'rejected' ? (
        <div className="mt-4 border-t border-border pt-4">
          {declining ? (
            <div className="space-y-3">
              <Field
                id={`reason-${l.id}`}
                label={live ? 'Why is this listing being taken down?' : 'Why is it declined?'}
                hint="The business sees this, so say what to fix."
              >
                <Textarea
                  id={`reason-${l.id}`}
                  rows={2}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                />
              </Field>
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={pending || reason.trim().length < 3}
                  onClick={() => void decide('rejected')}
                >
                  {live ? 'Take down' : 'Decline'}
                </Button>
                <Button variant="ghost" onClick={() => setDeclining(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {l.status === 'pending_approval' ? (
                <Button disabled={pending} onClick={() => void decide('approved')}>
                  Approve and publish
                </Button>
              ) : null}
              <Button variant="outline" onClick={() => setDeclining(true)}>
                {live ? 'Take down' : 'Decline'}
              </Button>
            </div>
          )}
        </div>
      ) : null}
    </Card>
  );
}
