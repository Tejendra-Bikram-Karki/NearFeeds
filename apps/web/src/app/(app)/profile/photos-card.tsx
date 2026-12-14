'use client';

import { DOCUMENT_RULES } from '@nearfeeds/constants';
import { Alert, Button } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRef, useState } from 'react';
import { Avatar, mediaUrl, PROFILE_CHANGED } from '@/components/avatar';
import { api, type CurrentUser } from '@/lib/api-client';
import type { PersonProfile } from '@/lib/types';
import { uploadDocument } from '@/lib/upload';
import { useApi } from '@/lib/use-api';

type Kind = 'avatar' | 'cover';

/** Output size: a square photo and a 4:1 banner, like LinkedIn. */
const SIZE: Record<Kind, { w: number; h: number }> = {
  avatar: { w: 512, h: 512 },
  cover: { w: 1600, h: 400 },
};

/**
 * Crops the picture to the right shape from its centre and scales it down in
 * the browser, so uploads stay small on mobile data.
 */
async function prepare(file: File, kind: Kind): Promise<File> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const { w, h } = SIZE[kind];
  const scale = Math.max(w / bitmap.width, h / bitmap.height);
  const sw = w / scale;
  const sh = h / scale;
  const canvas = document.createElement('canvas');
  canvas.width = Math.min(w, Math.round(bitmap.width * (w / sw)));
  canvas.height = Math.round(canvas.width * (h / w));
  canvas
    .getContext('2d')
    ?.drawImage(
      bitmap,
      (bitmap.width - sw) / 2,
      (bitmap.height - sh) / 2,
      sw,
      sh,
      0,
      0,
      canvas.width,
      canvas.height,
    );
  bitmap.close();
  const blob = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/jpeg', 0.86),
  );
  if (!blob) return file;
  return new File([blob], `${kind}.jpg`, { type: 'image/jpeg' });
}

/** Profile photo and cover image, edited in place on a preview of the profile header. */
export function PhotosCard() {
  const me = useApi<CurrentUser>('/me');
  const person = useApi<PersonProfile>(me.data ? `/people/${me.data.id}` : null);
  const [ids, setIds] = useState<{ avatar?: string | null; cover?: string | null }>({});
  const [busy, setBusy] = useState<Kind | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const inputs = { avatar: useRef<HTMLInputElement>(null), cover: useRef<HTMLInputElement>(null) };

  if (!me.data) return null;
  const avatarId = ids.avatar !== undefined ? ids.avatar : (person.data?.avatarId ?? null);
  const coverId = ids.cover !== undefined ? ids.cover : (person.data?.coverId ?? null);

  const save = async (kind: Kind, documentId: string | null) => {
    await api('/me/photo', { method: 'PUT', body: { kind, documentId } });
    setIds((prev) => ({ ...prev, [kind]: documentId }));
    // The header shows my photo too.
    window.dispatchEvent(new Event(PROFILE_CHANGED));
  };

  const onFile = async (kind: Kind, file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    const rules = DOCUMENT_RULES[kind];
    if (!(rules.contentTypes as readonly string[]).includes(file.type)) {
      setMessage({ tone: 'danger', text: 'Choose a JPG, PNG or WebP image.' });
      return;
    }
    setBusy(kind);
    try {
      const ready = await prepare(file, kind);
      if (ready.size > rules.maxBytes) {
        throw new Error(`The image is larger than ${rules.maxBytes / 1024 / 1024} MB.`);
      }
      const doc = await uploadDocument(ready, kind);
      await save(kind, doc.id);
      setMessage({
        tone: 'success',
        text: kind === 'avatar' ? 'Profile photo updated.' : 'Cover image updated.',
      });
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'The upload failed.' });
    } finally {
      setBusy(null);
      const input = inputs[kind].current;
      if (input) input.value = '';
    }
  };

  const remove = async (kind: Kind) => {
    setMessage(null);
    setBusy(kind);
    try {
      await save(kind, null);
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof Error ? e.message : 'Could not remove.' });
    } finally {
      setBusy(null);
    }
  };

  return (
    <section
      id="photos"
      aria-labelledby="photos-title"
      className="scroll-mt-32 overflow-hidden rounded-lg border border-border bg-surface"
    >
      <h2 id="photos-title" className="sr-only">
        Profile photo and cover image
      </h2>
      <div className="relative h-28 bg-gradient-to-r from-primary/80 via-primary/50 to-success/50 sm:h-40">
        {coverId ? (
          // eslint-disable-next-line @next/next/no-img-element -- signed, short-lived storage URLs
          <img src={mediaUrl(coverId)} alt="" className="absolute inset-0 size-full object-cover" />
        ) : null}
        <div className="absolute top-3 right-3 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            className="bg-surface/90"
            disabled={busy !== null}
            onClick={() => inputs.cover.current?.click()}
          >
            {busy === 'cover' ? 'Uploading…' : coverId ? 'Change cover' : 'Add cover image'}
          </Button>
          {coverId ? (
            <Button
              size="sm"
              variant="outline"
              className="bg-surface/90"
              disabled={busy !== null}
              onClick={() => void remove('cover')}
            >
              Remove cover
            </Button>
          ) : null}
        </div>
      </div>
      <div className="px-5 pb-5 sm:px-6">
        <div className="-mt-10 flex flex-wrap items-end gap-3 sm:-mt-12">
          <Avatar
            id={me.data.id}
            name={me.data.fullName}
            photoId={avatarId}
            className="relative z-10 size-20 border-4 border-surface text-xl sm:size-24 sm:text-2xl"
          />
          <div className="flex flex-wrap gap-2 pb-1">
            <Button
              size="sm"
              disabled={busy !== null}
              onClick={() => inputs.avatar.current?.click()}
            >
              {busy === 'avatar' ? 'Uploading…' : avatarId ? 'Change photo' : 'Add profile photo'}
            </Button>
            {avatarId ? (
              <Button
                size="sm"
                variant="ghost"
                disabled={busy !== null}
                onClick={() => void remove('avatar')}
              >
                Remove photo
              </Button>
            ) : null}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            A clear photo of your face helps employers and neighbours recognise you. JPG, PNG or
            WebP.
          </p>
          <Link
            href={`/people/${me.data.id}` as Route}
            className="text-sm font-medium text-primary hover:underline"
          >
            View my profile →
          </Link>
        </div>
        {message ? (
          <div className="mt-3">
            <Alert tone={message.tone}>{message.text}</Alert>
          </div>
        ) : null}
        {(['avatar', 'cover'] as const).map((kind) => (
          <input
            key={kind}
            ref={inputs[kind]}
            type="file"
            aria-label={kind === 'avatar' ? 'Profile photo file' : 'Cover image file'}
            accept={DOCUMENT_RULES[kind].contentTypes.join(',')}
            className="hidden"
            onChange={(e) => void onFile(kind, e.target.files?.[0])}
          />
        ))}
      </div>
    </section>
  );
}
