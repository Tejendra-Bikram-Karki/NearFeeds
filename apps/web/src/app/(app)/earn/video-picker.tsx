'use client';

import { Icon } from '@/components/icon';
import { DOCUMENT_RULES } from '@nearfeeds/constants';
import { cn } from '@nearfeeds/ui';
import { useEffect, useState } from 'react';

const RULES = DOCUMENT_RULES.reel_video;
const MAX_MB = RULES.maxBytes / 1024 / 1024;

/** Picks a video, checks its type and size in the browser, and previews it. */
export function VideoPicker({
  file,
  onFile,
  error,
}: {
  file: File | null;
  onFile: (file: File | null, error: string | null) => void;
  error?: string | null;
}) {
  const [preview, setPreview] = useState<string | null>(null);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    queueMicrotask(() => setPreview(url));
    return () => {
      URL.revokeObjectURL(url);
      setPreview(null);
    };
  }, [file]);

  const pick = (f: File | undefined) => {
    if (!f) return onFile(null, null);
    if (!(RULES.contentTypes as readonly string[]).includes(f.type)) {
      return onFile(null, 'Choose an MP4, WebM or MOV video.');
    }
    if (f.size > RULES.maxBytes) return onFile(null, `The video must be ${MAX_MB} MB or smaller.`);
    onFile(f, null);
  };

  return (
    <div className="space-y-2">
      <label
        htmlFor="reel-video"
        className={cn(
          'relative flex aspect-[9/16] max-h-[420px] w-full max-w-[236px] cursor-pointer items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed bg-muted text-center text-sm text-muted-foreground transition hover:border-primary',
          error ? 'border-danger' : 'border-border',
        )}
      >
        {preview ? (
          <video
            src={preview}
            className="h-full w-full object-cover"
            muted
            loop
            autoPlay
            playsInline
          />
        ) : (
          <span className="px-4">
            <span aria-hidden className="block text-4xl">
              <Icon name="video" />
            </span>
            <span className="mt-2 block font-medium text-foreground">Choose a video</span>
            <span className="block text-xs">
              Vertical works best. MP4, WebM or MOV, up to {MAX_MB} MB.
            </span>
          </span>
        )}
      </label>
      <input
        id="reel-video"
        type="file"
        accept={RULES.contentTypes.join(',')}
        className="sr-only"
        aria-invalid={Boolean(error)}
        onChange={(e) => pick(e.target.files?.[0])}
      />
      {file ? (
        <p className="text-xs text-muted-foreground">
          {file.name} · {(file.size / 1024 / 1024).toFixed(1)} MB
        </p>
      ) : null}
      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
    </div>
  );
}
