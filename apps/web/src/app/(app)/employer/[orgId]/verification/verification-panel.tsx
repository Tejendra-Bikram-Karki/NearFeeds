'use client';

import { DOCUMENT_RULES, ERROR_CODES } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Textarea } from '@nearfeeds/ui';
import { useRef, useState } from 'react';
import { ApiError, api } from '../../../../../lib/api-client';
import { openDocument, uploadDocument, type UploadedDocument } from '../../../../../lib/upload';
import { useApi } from '../../../../../lib/use-api';
import { PaymentRequired } from '../billing/post-billing';
import { useOrg } from '../org-shell';

const RULES = DOCUMENT_RULES.verification;

interface VerificationRequest {
  id: string;
  status: 'pending' | 'approved' | 'rejected';
  note: string | null;
  decisionReason: string | null;
  createdAt: string;
  reviewedAt: string | null;
  documents: UploadedDocument[];
}

const STATUS = {
  pending: { tone: 'warning', label: 'In review' },
  approved: { tone: 'success', label: 'Approved' },
  rejected: { tone: 'danger', label: 'Declined' },
} as const;

export function VerificationPanel() {
  const { org, readOnly, reload: reloadOrg } = useOrg();
  const requests = useApi<VerificationRequest[]>(`/orgs/${org.id}/verification-requests`);
  const input = useRef<HTMLInputElement>(null);
  const [files, setFiles] = useState<UploadedDocument[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [paymentNeeded, setPaymentNeeded] = useState<string | null>(null);

  const canSubmit = !readOnly && org.verification !== 'verified' && org.verification !== 'pending';

  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    setMessage(null);
    setBusy(true);
    try {
      for (const file of Array.from(list)) {
        if (!(RULES.contentTypes as readonly string[]).includes(file.type)) {
          throw new Error(`${file.name}: upload a PDF, JPG or PNG.`);
        }
        if (file.size > RULES.maxBytes) throw new Error(`${file.name} is larger than 10 MB.`);
        const doc = await uploadDocument(file, 'verification', org.id);
        setFiles((f) => [...f, doc]);
      }
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'The upload failed.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const submit = async () => {
    setMessage(null);
    setPaymentNeeded(null);
    setBusy(true);
    try {
      await api(`/orgs/${org.id}/verification-requests`, {
        body: { documentIds: files.map((f) => f.id), note: note || undefined },
      });
      setFiles([]);
      setNote('');
      setMessage({
        tone: 'success',
        text: 'Sent for review. We usually reply within 2 working days.',
      });
      requests.reload();
      reloadOrg();
    } catch (e) {
      if (e instanceof ApiError && e.code === ERROR_CODES.PAYMENT_REQUIRED) {
        setPaymentNeeded(e.message);
      } else {
        setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not submit.' });
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {paymentNeeded ? (
        <PaymentRequired orgId={org.id} kind="org_verification" message={paymentNeeded} />
      ) : null}
      <Card
        title="Get the Business Verified badge"
        description="Upload your company registration certificate and PAN/VAT certificate. A NearFeeds reviewer checks them by hand. Documents are private to your organization and our reviewers."
      >
        {org.verification === 'verified' ? (
          <p className="text-sm text-success">Your organization is verified.</p>
        ) : org.verification === 'pending' ? (
          <p className="text-sm">Your documents are in review.</p>
        ) : null}
        {canSubmit ? (
          <div className="space-y-4">
            {!org.panNumber || !org.legalName ? (
              <Alert tone="warning">
                Add your legal name and PAN number on the Overview tab first, so the reviewer can
                match them.
              </Alert>
            ) : null}
            {files.length ? (
              <ul className="space-y-1 text-sm">
                {files.map((f) => (
                  <li key={f.id} className="flex items-center gap-3">
                    <span>{f.fileName}</span>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setFiles((l) => l.filter((x) => x.id !== f.id))}
                    >
                      Remove
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
            <label htmlFor="verification-files" className="sr-only">
              Verification documents
            </label>
            <input
              ref={input}
              id="verification-files"
              type="file"
              multiple
              accept={RULES.contentTypes.join(',')}
              className="hidden"
              onChange={(e) => void onFiles(e.target.files)}
            />
            <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
              {busy ? 'Uploading...' : 'Upload documents'}
            </Button>
            <Field id="verification-note" label="Note for the reviewer (optional)">
              <Textarea
                id="verification-note"
                rows={2}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            </Field>
            <Button disabled={busy || files.length === 0} onClick={() => void submit()}>
              Submit for review
            </Button>
          </div>
        ) : null}
      </Card>

      <Card title="Past requests">
        {requests.data?.length ? (
          <ul className="divide-y divide-border">
            {requests.data.map((r) => (
              <li key={r.id} className="space-y-1 py-3 text-sm">
                <p className="flex items-center gap-2">
                  <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
                  <span className="text-muted-foreground">
                    Sent {new Date(r.createdAt).toLocaleDateString('en-GB')}
                  </span>
                </p>
                {r.decisionReason ? <p>Reviewer: {r.decisionReason}</p> : null}
                <p className="flex flex-wrap gap-2">
                  {r.documents.map((d) => (
                    <button
                      key={d.id}
                      type="button"
                      className="underline"
                      onClick={() => void openDocument(d.id)}
                    >
                      {d.fileName}
                    </button>
                  ))}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No requests yet.</p>
        )}
      </Card>
    </div>
  );
}
