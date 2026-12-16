'use client';

import { Alert, Button, Card, Field, Input } from '@nearfeeds/ui';
import Link from 'next/link';
import { useState } from 'react';
import { api, friendlyError } from '../../../lib/api-client';
import { openDocument } from '../../../lib/upload';
import { useApi } from '../../../lib/use-api';
import { useAdminOverview } from './admin-shell';

interface QueueItem {
  id: string;
  note: string | null;
  createdAt: string;
  documents: { id: string; fileName: string; sizeBytes: number }[];
  organization: {
    id: string;
    name: string;
    legalName: string | null;
    slug: string;
    panNumber: string | null;
    registrationNumber: string | null;
  };
}

export function VerificationQueue() {
  const queue = useApi<QueueItem[]>('/admin/verification-requests?limit=50');
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (queue.error) {
    return (
      <Alert tone="danger">
        {queue.error.code === 'MFA_REQUIRED' ? (
          <>
            Admin tools need two-factor authentication.{' '}
            <Link href="/account/security" className="underline">
              Turn it on
            </Link>
            .
          </>
        ) : (
          queue.error.message
        )}
      </Alert>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-sm text-muted-foreground">
          Check the registration certificate and PAN/VAT document against the details the
          organization entered. Every document you open is recorded in the audit log.
        </p>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {queue.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No requests waiting for review.</p>
        </Card>
      ) : null}
      {queue.data?.map((item) => (
        <QueueCard
          key={item.id}
          item={item}
          onDecided={(text) => {
            setMessage({ tone: 'success', text });
            queue.reload();
            overview.reload();
          }}
          onError={(text) => setMessage({ tone: 'danger', text })}
        />
      ))}
    </div>
  );
}

function QueueCard({
  item,
  onDecided,
  onError,
}: {
  item: QueueItem;
  onDecided: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const o = item.organization;

  const decide = async (decision: 'approved' | 'rejected') => {
    setPending(true);
    try {
      await api(`/admin/verification-requests/${item.id}/decision`, {
        body: { decision, reason: reason || undefined },
      });
      onDecided(`${o.name} was ${decision === 'approved' ? 'verified' : 'declined'}.`);
    } catch (e) {
      onError(friendlyError(e, 'Could not save the decision.'));
      setPending(false);
    }
  };

  return (
    <Card title={o.name} description={`Sent ${new Date(item.createdAt).toLocaleString('en-GB')}`}>
      <div className="space-y-4 text-sm">
        <dl className="grid gap-2 sm:grid-cols-3">
          <div>
            <dt className="text-muted-foreground">Legal name</dt>
            <dd>{o.legalName ?? 'Not given'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Tax number</dt>
            <dd>{o.panNumber ?? 'Not given'}</dd>
          </div>
          <div>
            <dt className="text-muted-foreground">Registration number</dt>
            <dd>{o.registrationNumber ?? 'Not given'}</dd>
          </div>
        </dl>
        {item.note ? <p>Note: {item.note}</p> : null}
        <div className="flex flex-wrap gap-2">
          {item.documents.map((d) => (
            <Button
              key={d.id}
              size="sm"
              variant="outline"
              onClick={() => void openDocument(d.id).catch((e: Error) => onError(e.message))}
            >
              Open {d.fileName}
            </Button>
          ))}
        </div>
        <Field id={`reason-${item.id}`} label="Reason (required to decline)">
          <Input
            id={`reason-${item.id}`}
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
