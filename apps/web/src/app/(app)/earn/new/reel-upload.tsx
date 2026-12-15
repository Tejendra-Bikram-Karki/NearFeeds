'use client';

import { EARN_RULES } from '@nearfeeds/constants';
import { Alert, Button, Card, Field, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { uploadDocument } from '@/lib/upload';
import { VideoPicker } from '../video-picker';

/** Post a reel: pick a video, add a caption, upload and publish. */
export function ReelUpload() {
  const router = useRouter();
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [step, setStep] = useState<'idle' | 'uploading' | 'posting'>('idle');
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setFileError('Choose a video first.');
    setError(null);
    try {
      setStep('uploading');
      const doc = await uploadDocument(file, 'reel_video');
      setStep('posting');
      const res = await api<{ data: { id: string } }>('/earn/reels', {
        body: { videoDocumentId: doc.id, caption: caption.trim() || undefined },
      });
      router.push(`/earn/r/${res.data.id}` as Route);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not post the reel.');
      if (err instanceof ApiError && err.fieldErrors.length) {
        setError(err.fieldErrors.map((f) => f.message).join(' '));
      }
      setStep('idle');
    }
  };

  return (
    <Card title="Post a reel" description="Share a short vertical video with people on NearFeeds.">
      <form onSubmit={(e) => void submit(e)} className="grid gap-6 sm:grid-cols-[auto_1fr]">
        <VideoPicker
          file={file}
          error={fileError}
          onFile={(f, err) => {
            setFile(f);
            setFileError(err);
          }}
        />
        <div className="space-y-4">
          <Field id="reel-caption" label="Caption">
            <Textarea
              id="reel-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={EARN_RULES.captionMax}
              rows={5}
              placeholder="What is happening in this video?"
            />
          </Field>
          <p className="text-xs text-muted-foreground">
            {caption.length}/{EARN_RULES.captionMax}. Post only videos you made or have the right to
            share. Reels that break the rules are removed.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          <Button type="submit" disabled={step !== 'idle'}>
            {step === 'uploading'
              ? 'Uploading video…'
              : step === 'posting'
                ? 'Posting…'
                : 'Post reel'}
          </Button>
        </div>
      </form>
    </Card>
  );
}
