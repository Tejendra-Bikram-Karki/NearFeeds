'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Input } from '@nearfeeds/ui';
import { useState } from 'react';
import { api } from '../../../lib/api-client';
import { type EmployerJob, areaName, formatSalary } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';

type QueuedJob = EmployerJob & {
  organization: { id: string; name: string; slug: string; verification: string };
};

/** Jobs from unverified employers waiting for a moderator (Q3). */
export function JobQueue() {
  const queue = useApi<QueuedJob[]>('/admin/jobs');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (queue.error) {
    return queue.error.status === 403 ? null : <Alert tone="danger">{queue.error.message}</Alert>;
  }

  return (
    <section className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Jobs waiting for approval</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Jobs from employers without the Business Verified badge. Check that the job is real, legal
          and clearly described.
        </p>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {queue.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No jobs waiting.</p>
        </Card>
      ) : null}
      {queue.data?.map((job) => (
        <JobItem
          key={job.id}
          job={job}
          onDone={(text) => {
            setMessage({ tone: 'success', text });
            queue.reload();
          }}
          onError={(text) => setMessage({ tone: 'danger', text })}
        />
      ))}
    </section>
  );
}

function JobItem({
  job,
  onDone,
  onError,
}: {
  job: QueuedJob;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const decide = async (decision: 'approved' | 'rejected') => {
    setPending(true);
    try {
      await api(`/admin/jobs/${job.id}/decision`, {
        body: { decision, reason: reason || undefined },
      });
      onDone(
        `"${job.title}" was ${decision === 'approved' ? 'approved and is live' : 'declined'}.`,
      );
    } catch (e) {
      onError(e instanceof Error ? e.message : 'Could not save the decision.');
      setPending(false);
    }
  };
  const salary = formatSalary(job.salaryMin, job.salaryMax);
  return (
    <Card
      title={job.title}
      description={`${job.organization.name} · ${job.branch ? areaName(job.branch.location) : 'Remote'} · ${
        LABELS.employmentType[job.employmentType as keyof typeof LABELS.employmentType]
      }${salary ? ` · ${salary}` : ''}`}
    >
      <div className="space-y-4 text-sm">
        <p className="whitespace-pre-line">{job.description}</p>
        <Field id={`job-reason-${job.id}`} label="Reason (required to decline)">
          <Input
            id={`job-reason-${job.id}`}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
          />
        </Field>
        <div className="flex gap-2">
          <Button disabled={pending} onClick={() => void decide('approved')}>
            Approve
          </Button>
          <Button
            variant="outline"
            disabled={pending || !reason.trim()}
            onClick={() => void decide('rejected')}
          >
            Decline
          </Button>
        </div>
      </div>
    </Card>
  );
}
