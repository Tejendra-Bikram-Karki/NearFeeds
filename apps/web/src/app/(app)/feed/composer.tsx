'use client';

import { Icon } from '@/components/icon';
import {
  DOCUMENT_RULES,
  POST_BODY_MAX,
  POST_IMAGES_MAX,
  POST_KIND_LABELS,
  POST_KIND_PROMPTS,
  POST_KINDS,
  type PostKind,
} from '@nearfeeds/constants';
import { Button, cn } from '@nearfeeds/ui';
import { useRef, useState } from 'react';
import { Avatar } from '@/components/avatar';
import { MentionTextarea, useMentions } from '@/components/mention-textarea';
import { api, ApiError, friendlyError } from '@/lib/api-client';
import { shrinkImage } from '@/lib/image';
import type { FeedPost, Place } from '@/lib/types';
import { uploadDocument } from '@/lib/upload';
import { isKnownPlace, placeLabel } from '@/lib/geo';
import { AreaPicker } from './area-picker';
import { KIND_STYLE } from './kind-style';

/** Writing a post: pick a kind, write, and post it to the area shown. */
export function Composer({
  me,
  area,
  onPosted,
}: {
  me: { id: string; fullName: string; avatarId?: string | null };
  area: Place | null;
  onPosted: (p: FeedPost) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<PostKind>('update');
  const [body, setBody] = useState('');
  const [postArea, setPostArea] = useState<Place | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Photos: uploading ones have no id yet. */
  const [photos, setPhotos] = useState<{ key: string; id: string | null; preview: string }[]>([]);
  const fileInput = useRef<HTMLInputElement>(null);
  const mentions = useMentions();
  // Posts attach to a known town; a raw device or geocoder spot needs a pick first.
  const where = isKnownPlace(postArea ?? area) ? (postArea ?? area) : null;
  const uploading = photos.some((p) => !p.id);

  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const room = POST_IMAGES_MAX - photos.length;
    const chosen = [...files].slice(0, room);
    if (files.length > room) setError(`You can add up to ${POST_IMAGES_MAX} photos.`);
    const allowed = DOCUMENT_RULES.post_image.contentTypes as readonly string[];
    for (const file of chosen) {
      if (!allowed.includes(file.type)) {
        setError('Choose JPG, PNG or WebP photos.');
        continue;
      }
      const key = `${Date.now()}-${Math.random()}`;
      const preview = URL.createObjectURL(file);
      setPhotos((prev) => [...prev, { key, id: null, preview }]);
      try {
        const small = await shrinkImage(file, { w: 1600, h: 1600, mode: 'fit' });
        if (small.size > DOCUMENT_RULES.post_image.maxBytes) {
          throw new Error('That photo is too large.');
        }
        const doc = await uploadDocument(small, 'post_image');
        setPhotos((prev) => prev.map((p) => (p.key === key ? { ...p, id: doc.id } : p)));
      } catch (e) {
        URL.revokeObjectURL(preview);
        setPhotos((prev) => prev.filter((p) => p.key !== key));
        setError(friendlyError(e, 'A photo could not be uploaded.'));
      }
    }
    if (fileInput.current) fileInput.current.value = '';
  };

  const removePhoto = (key: string) =>
    setPhotos((prev) => {
      const gone = prev.find((p) => p.key === key);
      if (gone) URL.revokeObjectURL(gone.preview);
      return prev.filter((p) => p.key !== key);
    });

  const submit = async () => {
    if (!where) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ data: FeedPost }>('/feed/posts', {
        body: {
          kind,
          body: mentions.encode(body),
          localityId: where.id,
          imageIds: photos.flatMap((p) => (p.id ? [p.id] : [])),
        },
      });
      onPosted(res.data);
      setBody('');
      mentions.reset();
      photos.forEach((p) => URL.revokeObjectURL(p.preview));
      setPhotos([]);
      setOpen(false);
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not publish your post.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section
      aria-label="Create a post"
      className="rounded-2xl border border-border bg-surface p-4 shadow-sm sm:p-5"
    >
      <div className="flex items-start gap-3">
        <Avatar id={me.id} name={me.fullName} photoId={me.avatarId} />
        {open ? (
          <div className="min-w-0 flex-1 space-y-3">
            <div role="radiogroup" aria-label="Post type" className="flex flex-wrap gap-2">
              {POST_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={kind === k}
                  onClick={() => setKind(k)}
                  className={cn(
                    'inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-sm transition-colors',
                    kind === k
                      ? 'border-primary bg-primary text-primary-foreground'
                      : 'border-border hover:border-primary hover:text-primary',
                  )}
                >
                  <Icon name={KIND_STYLE[k].icon} />
                  {POST_KIND_LABELS[k]}
                </button>
              ))}
            </div>
            <label htmlFor="post-body" className="sr-only">
              Your post
            </label>
            <MentionTextarea
              id="post-body"
              autoFocus
              rows={4}
              maxLength={POST_BODY_MAX}
              value={body}
              onChange={setBody}
              onMention={mentions.add}
              placeholder={`${POST_KIND_PROMPTS[kind]} (type @ to mention someone)`}
              className="w-full resize-y rounded-xl border border-border bg-surface px-3.5 py-3 text-[0.95rem] leading-relaxed focus:border-primary focus:ring-2 focus:ring-primary/20 focus:outline-none"
            />
            {photos.length ? (
              <ul aria-label="Photos to post" className="grid grid-cols-4 gap-2">
                {photos.map((p, i) => (
                  <li key={p.key} className="relative aspect-square overflow-hidden rounded-lg">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local preview */}
                    <img
                      src={p.preview}
                      alt=""
                      className={cn('size-full object-cover', !p.id && 'opacity-50')}
                    />
                    {p.id ? null : (
                      <span className="absolute inset-0 flex items-center justify-center text-xs font-medium">
                        Uploading…
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove photo ${i + 1}`}
                      onClick={() => removePhoto(p.key)}
                      className="absolute top-1 right-1 rounded-full bg-black/60 px-1.5 text-sm text-white hover:bg-black/80"
                    >
                      <Icon name="x" />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
            <input
              ref={fileInput}
              type="file"
              multiple
              aria-label="Add photos"
              accept={DOCUMENT_RULES.post_image.contentTypes.join(',')}
              className="hidden"
              onChange={(e) => void addPhotos(e.target.files)}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="text-sm text-muted-foreground">
                {changing ? (
                  <div className="w-64">
                    <AreaPicker
                      allowDevice={false}
                      label="Area for this post"
                      onPick={(p) => {
                        setPostArea(p);
                        setChanging(false);
                      }}
                    />
                  </div>
                ) : (
                  <span>
                    <Icon name="map-pin" /> Posting to{' '}
                    <strong className="text-foreground">
                      {where ? placeLabel(where) : 'choose a nearby town'}
                    </strong>{' '}
                    <button
                      type="button"
                      className="text-primary hover:underline"
                      onClick={() => setChanging(true)}
                    >
                      Change
                    </button>
                  </span>
                )}
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={photos.length >= POST_IMAGES_MAX}
                  onClick={() => fileInput.current?.click()}
                  className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-sm text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  <Icon name="image" /> Photo
                </button>
                <span className="text-xs text-muted-foreground tabular-nums">
                  {body.length}/{POST_BODY_MAX}
                </span>
                <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
                  Cancel
                </Button>
                <Button
                  size="sm"
                  disabled={busy || uploading || (!body.trim() && !photos.length) || !where}
                  onClick={() => void submit()}
                >
                  {busy ? 'Posting…' : 'Post'}
                </Button>
              </div>
            </div>
            <p className="text-xs text-muted-foreground">
              Only the area is shown, never your exact location. Be kind and keep it useful for
              people nearby.
            </p>
            {error ? (
              <p role="alert" className="text-sm text-danger">
                {error}
              </p>
            ) : null}
          </div>
        ) : (
          <div className="min-w-0 flex-1 space-y-3">
            <button
              type="button"
              onClick={() => setOpen(true)}
              className="h-11 w-full rounded-full border border-border bg-muted/60 px-4 text-left text-sm text-muted-foreground hover:bg-muted"
            >
              Start a post for people near {area?.name ?? 'you'}…
            </button>
            <div className="flex flex-wrap gap-1">
              {POST_KINDS.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => {
                    setKind(k);
                    setOpen(true);
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-sm text-muted-foreground hover:bg-muted hover:text-foreground"
                >
                  <Icon name={KIND_STYLE[k].icon} />
                  {POST_KIND_LABELS[k]}
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
