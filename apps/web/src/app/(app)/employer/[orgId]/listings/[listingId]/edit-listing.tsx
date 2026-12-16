'use client';

import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { ListingForm } from '../../../../../../components/listing-form';
import { api } from '../../../../../../lib/api-client';
import type { BusinessListing } from '../../../../../../lib/types';
import { useApi } from '../../../../../../lib/use-api';
import { JobStatus } from '../../jobs/job-status';
import { BoostOffer, PayToPublish } from '../../billing/post-billing';
import { checkoutHref } from '../../billing/billing-types';
import { useOrg } from '../../org-shell';

type Action = 'publish' | 'pause' | 'resume' | 'close';

const ACTIONS: Record<string, { action: Action; label: string; primary?: boolean }[]> = {
  draft: [{ action: 'publish', label: 'Publish', primary: true }],
  rejected: [{ action: 'publish', label: 'Send for review again', primary: true }],
  expired: [
    { action: 'publish', label: 'Publish again', primary: true },
    { action: 'close', label: 'Close' },
  ],
  pending_approval: [{ action: 'close', label: 'Withdraw and close' }],
  awaiting_payment: [{ action: 'close', label: 'Withdraw and close' }],
  published: [
    { action: 'pause', label: 'Pause' },
    { action: 'close', label: 'Close' },
  ],
  paused: [
    { action: 'resume', label: 'Resume', primary: true },
    { action: 'close', label: 'Close' },
  ],
  closed: [],
};

export function EditListing() {
  const { org, can, readOnly } = useOrg();
  const router = useRouter();
  const { listingId } = useParams<{ listingId: string }>();
  const listing = useApi<BusinessListing>(`/orgs/${org.id}/listings/${listingId}`);
  const [updated, setUpdated] = useState<BusinessListing | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const current = updated ?? listing.data;

  if (listing.error) return <Alert tone="danger">{listing.error.message}</Alert>;
  if (!current) return <p className="text-sm text-muted-foreground">Loading...</p>;

  const act = async (action: Action) => {
    setMessage(null);
    try {
      const res = await api<{ data: BusinessListing }>(
        `/orgs/${org.id}/listings/${current.id}/actions`,
        { body: { action } },
      );
      setUpdated(res.data);
      if (res.data.status === 'awaiting_payment') {
        router.push(checkoutHref(org.id, { kind: 'listing_post', target: res.data.id }) as Route);
        return;
      }
      setMessage({
        tone: 'success',
        text:
          res.data.status === 'pending_approval'
            ? 'Sent to NearFeeds for review. It goes live once approved.'
            : res.data.status === 'published'
              ? 'Your listing is live.'
              : 'Saved.',
      });
    } catch (e) {
      setMessage({
        tone: 'danger',
        text: e instanceof Error ? e.message : 'Something went wrong.',
      });
    }
  };

  const actions = (ACTIONS[current.displayStatus] ?? []).filter(
    (a) => a.action !== 'publish' || can(O.JOBS_PUBLISH),
  );

  return (
    <div className="space-y-6">
      <Card
        title={
          <span className="flex flex-wrap items-center gap-2">
            {current.title} <JobStatus status={current.displayStatus} />
          </span>
        }
        description={
          current.displayStatus === 'published' && current.expiresAt
            ? `${current.sector.name} · live until ${new Date(current.expiresAt).toLocaleDateString('en-GB')}`
            : current.sector.name
        }
        actions={
          current.displayStatus === 'published' ? (
            <Link
              href={`/explore/${current.sector.slug}/${current.id}` as Route}
              className="text-sm underline"
            >
              View public page
            </Link>
          ) : null
        }
      >
        <div className="space-y-3">
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          {current.status === 'pending_approval' ? (
            <Alert tone="warning">
              Waiting for approval. People cannot find this listing until NearFeeds approves it,
              usually within a working day. Business Verified businesses publish straight away.
            </Alert>
          ) : null}
          {current.status === 'awaiting_payment' ? (
            <PayToPublish orgId={org.id} kind="listing_post" targetId={current.id} />
          ) : null}
          {current.status === 'removed' ? (
            <Alert tone="danger">
              NearFeeds removed this listing
              {current.moderationReason ? `: ${current.moderationReason}` : '.'} Contact support if
              you think this is a mistake.
            </Alert>
          ) : null}
          {current.displayStatus === 'published' ? (
            <BoostOffer
              orgId={org.id}
              kind="featured_listing"
              targetId={current.id}
              promotionTier={current.promotionTier}
              promotedUntil={current.promotedUntil}
            />
          ) : null}
          {current.status === 'rejected' && current.moderationReason ? (
            <Alert tone="danger">Not approved: {current.moderationReason}</Alert>
          ) : null}
          {can(O.JOBS_WRITE) && !readOnly && actions.length ? (
            <div className="flex flex-wrap gap-2">
              {actions.map((a) => (
                <Button
                  key={a.action}
                  variant={a.primary ? 'primary' : 'outline'}
                  onClick={() => void act(a.action)}
                >
                  {a.label}
                </Button>
              ))}
            </div>
          ) : null}
        </div>
      </Card>
      {current.status !== 'closed' ? (
        <Card title="Listing details">
          <ListingForm
            key={current.updatedAt}
            orgId={org.id}
            initial={current}
            disabled={readOnly || !can(O.JOBS_WRITE)}
            submitLabel="Save changes"
            onSubmit={async (body) => {
              const res = await api<{ data: BusinessListing }>(
                `/orgs/${org.id}/listings/${current.id}`,
                { method: 'PUT', body },
              );
              setUpdated(res.data);
              setMessage({
                tone: 'success',
                text:
                  res.data.status === 'pending_approval' && current.status !== 'pending_approval'
                    ? 'Saved. The changes go to NearFeeds for review before they show.'
                    : 'Saved.',
              });
            }}
          />
        </Card>
      ) : null}
    </div>
  );
}
