'use client';

import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import { useState } from 'react';
import { JobForm } from '../../../../../../components/job-form';
import { api } from '../../../../../../lib/api-client';
import type { EmployerJob } from '../../../../../../lib/types';
import { useApi } from '../../../../../../lib/use-api';
import { BoostOffer, PayToPublish } from '../../billing/post-billing';
import { checkoutHref } from '../../billing/billing-types';
import { useOrg } from '../../org-shell';
import { JobStatus } from '../job-status';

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

export function EditJob() {
  const { org, can, readOnly } = useOrg();
  const router = useRouter();
  const { jobId } = useParams<{ jobId: string }>();
  const job = useApi<EmployerJob>(`/orgs/${org.id}/jobs/${jobId}`);
  const [updated, setUpdated] = useState<EmployerJob | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const current = updated ?? job.data;

  if (job.error) return <Alert tone="danger">{job.error.message}</Alert>;
  if (!current) return <p className="text-sm text-muted-foreground">Loading...</p>;

  const act = async (action: Action) => {
    setMessage(null);
    try {
      const res = await api<{ data: EmployerJob }>(`/orgs/${org.id}/jobs/${current.id}/actions`, {
        body: { action },
      });
      setUpdated(res.data);
      if (res.data.status === 'awaiting_payment') {
        router.push(checkoutHref(org.id, { kind: 'job_post', target: res.data.id }) as Route);
        return;
      }
      const text =
        res.data.status === 'pending_approval'
          ? 'Sent to NearFeeds for review. It goes live once approved.'
          : res.data.status === 'published'
            ? 'The job is live.'
            : 'Saved.';
      setMessage({ tone: 'success', text });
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
            ? `Live until ${new Date(current.expiresAt).toLocaleDateString('en-GB')}`
            : undefined
        }
        actions={
          current.displayStatus === 'published' ? (
            <Link href={`/jobs/${current.id}` as Route} className="text-sm underline">
              View public page
            </Link>
          ) : null
        }
      >
        <div className="space-y-3">
          {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
          {current.status === 'pending_approval' ? (
            <Alert tone="warning">
              Waiting for approval. Job seekers cannot find this job until NearFeeds approves it,
              usually within a working day. Business Verified employers publish straight away.
            </Alert>
          ) : null}
          {current.status === 'awaiting_payment' ? (
            <PayToPublish orgId={org.id} kind="job_post" targetId={current.id} />
          ) : null}
          {current.status === 'removed' ? (
            <Alert tone="danger">
              NearFeeds removed this job
              {current.moderationReason ? `: ${current.moderationReason}` : '.'} Contact support if
              you think this is a mistake.
            </Alert>
          ) : null}
          {current.displayStatus === 'published' ? (
            <BoostOffer
              orgId={org.id}
              kind="premium_job"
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
        <Card title="Job details">
          <JobForm
            key={current.updatedAt}
            orgId={org.id}
            initial={current}
            disabled={readOnly || !can(O.JOBS_WRITE)}
            submitLabel="Save changes"
            onSubmit={async (body) => {
              const res = await api<{ data: EmployerJob }>(`/orgs/${org.id}/jobs/${current.id}`, {
                method: 'PUT',
                body,
              });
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
