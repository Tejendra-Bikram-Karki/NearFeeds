'use client';

import { DOCUMENT_RULES } from '@nearfeeds/constants';
import { Alert, Button, Card } from '@nearfeeds/ui';
import { useRef, useState } from 'react';
import { api } from '../../../lib/api-client';
import type { CandidateProfile } from '../../../lib/types';
import { openDocument, uploadDocument } from '../../../lib/upload';
import type { OnProfile } from './profile-editor';

const RULES = DOCUMENT_RULES.resume;

export function ResumeCard({
  profile,
  onSaved,
}: {
  profile: CandidateProfile;
  onSaved: OnProfile;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const setResume = async (documentId: string | null) => {
    const res = await api<{ data: CandidateProfile }>('/candidates/me/resume', {
      method: 'PUT',
      body: { documentId },
    });
    onSaved(res.data);
  };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    if (!(RULES.contentTypes as readonly string[]).includes(file.type)) {
      setMessage({ tone: 'danger', text: 'Upload a PDF or Word document.' });
      return;
    }
    if (file.size > RULES.maxBytes) {
      setMessage({ tone: 'danger', text: 'The file is larger than 5 MB.' });
      return;
    }
    setBusy(true);
    try {
      const doc = await uploadDocument(file, 'resume');
      await setResume(doc.id);
      setMessage({ tone: 'success', text: 'Resume uploaded.' });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'The upload failed.' });
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  const remove = async () => {
    setMessage(null);
    setBusy(true);
    try {
      await setResume(null);
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not remove.' });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title="Resume"
      description="PDF or Word, up to 5 MB. Only employers you apply to can open it."
    >
      <div className="space-y-4">
        {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
        {profile.resume ? (
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span className="font-medium">{profile.resume.fileName}</span>
            <span className="text-muted-foreground">
              {Math.ceil(profile.resume.sizeBytes / 1024)} KB
            </span>
            <Button size="sm" variant="ghost" onClick={() => void openDocument(profile.resume!.id)}>
              Open
            </Button>
            <Button size="sm" variant="ghost" disabled={busy} onClick={() => void remove()}>
              Remove
            </Button>
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">No resume uploaded yet.</p>
        )}
        <div>
          <label htmlFor="resume-file" className="sr-only">
            Resume file
          </label>
          <input
            ref={input}
            id="resume-file"
            type="file"
            accept={RULES.contentTypes.join(',')}
            className="hidden"
            onChange={(e) => void onFile(e.target.files?.[0])}
          />
          <Button variant="outline" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? 'Uploading...' : profile.resume ? 'Replace resume' : 'Upload resume'}
          </Button>
        </div>
      </div>
    </Card>
  );
}
