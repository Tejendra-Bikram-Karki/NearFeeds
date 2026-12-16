'use client';

import {
  AD_STATUS_LABELS,
  EARN_RULES as E,
  ORGANIZATION_PERMISSIONS as O,
  ERROR_CODES,
  compactCount,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Progress, Textarea } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { uploadDocument } from '@/lib/upload';
import { useApi } from '@/lib/use-api';
import type { Ad } from '../../../earn/ad-types';
import { VideoPicker } from '../../../earn/video-picker';
import { PaymentRequired } from '../billing/post-billing';
import { useOrg } from '../org-shell';

const TONE = {
  pending: 'warning',
  active: 'success',
  paused: 'neutral',
  rejected: 'danger',
  ended: 'neutral',
} as const;

/** An organization's sponsored reels: create one, see its reach, pause or end it. */
export function AdsPanel() {
  const { org, can, readOnly } = useOrg();
  const ads = useApi<Ad[]>(`/orgs/${org.id}/ads`);
  const [creating, setCreating] = useState(false);
  const manage = can(O.PROFILE_MANAGE) && !readOnly;

  if (ads.error?.status === 404) {
    return (
      <Alert tone="info">
        Sponsored reels open when NearFeeds switches on Earn. Check back soon.
      </Alert>
    );
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold">Sponsored reels</h2>
          <p className="text-sm text-muted-foreground">
            Show a short video to people on Earn. Members collect the points you offer when they
            watch it for {E.adMinWatchMs / 1000} seconds, once each. Every ad is reviewed before it
            runs.
          </p>
        </div>
        {manage && !creating ? (
          <Button onClick={() => setCreating(true)}>New sponsored reel</Button>
        ) : null}
      </div>
      {creating ? (
        <AdForm
          orgId={org.id}
          onDone={() => {
            setCreating(false);
            ads.reload();
          }}
          onCancel={() => setCreating(false)}
        />
      ) : null}
      {ads.error ? <Alert tone="danger">{ads.error.message}</Alert> : null}
      {ads.data?.length === 0 && !creating ? (
        <Card>
          <p className="text-sm text-muted-foreground">No sponsored reels yet.</p>
        </Card>
      ) : null}
      <ul className="grid gap-4 md:grid-cols-2">
        {ads.data?.map((ad) => (
          <li key={ad.id}>
            <AdCard ad={ad} orgId={org.id} manage={manage} onChange={ads.reload} />
          </li>
        ))}
      </ul>
    </div>
  );
}

function AdCard({
  ad,
  orgId,
  manage,
  onChange,
}: {
  ad: Ad;
  orgId: string;
  manage: boolean;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const set = async (status: 'active' | 'paused' | 'ended') => {
    setBusy(true);
    setError(null);
    try {
      await api(`/orgs/${orgId}/ads/${ad.id}`, { method: 'PATCH', body: { status } });
      onChange();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not update the ad.');
    } finally {
      setBusy(false);
    }
  };
  const spent = ad.paidViews * ad.rewardPoints;
  return (
    <Card>
      <div className="flex gap-4">
        <video
          src={ad.reel.videoUrl}
          className="aspect-[9/16] w-24 shrink-0 rounded-xl bg-black object-cover"
          muted
          preload="metadata"
          controls
        />
        <div className="min-w-0 flex-1 space-y-2">
          <Badge tone={TONE[ad.status]}>{AD_STATUS_LABELS[ad.status]}</Badge>
          <p className="line-clamp-2 text-sm">{ad.reel.caption ?? 'No caption'}</p>
          <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs text-muted-foreground">
            <dt>Points per view</dt>
            <dd className="text-foreground">{ad.rewardPoints}</dd>
            <dt>Paid views</dt>
            <dd className="text-foreground">
              {ad.paidViews.toLocaleString()} / {ad.maxViews.toLocaleString()}
            </dd>
            <dt>Total views</dt>
            <dd className="text-foreground">{compactCount(ad.reel.views)}</dd>
          </dl>
          <Progress
            value={Math.round((spent / ad.budgetPoints) * 100)}
            label={`${spent} of ${ad.budgetPoints} points given out`}
          />
          {ad.reviewNote ? (
            <p className="text-xs text-muted-foreground">Review note: {ad.reviewNote}</p>
          ) : null}
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {manage ? (
            <div className="flex flex-wrap gap-2">
              {ad.status === 'active' ? (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void set('paused')}
                >
                  Pause
                </Button>
              ) : null}
              {ad.status === 'paused' ? (
                <Button size="sm" disabled={busy} onClick={() => void set('active')}>
                  Resume
                </Button>
              ) : null}
              {['active', 'paused', 'pending'].includes(ad.status) ? (
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => void set('ended')}>
                  End
                </Button>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </Card>
  );
}

function AdForm({
  orgId,
  onDone,
  onCancel,
}: {
  orgId: string;
  onDone: () => void;
  onCancel: () => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [caption, setCaption] = useState('');
  const [linkUrl, setLinkUrl] = useState('');
  const [linkLabel, setLinkLabel] = useState('');
  const [rewardPoints, setRewardPoints] = useState(5);
  const [maxViews, setMaxViews] = useState(1000);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paymentNeeded, setPaymentNeeded] = useState<string | null>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file) return setFileError('Choose a video first.');
    setBusy(true);
    setError(null);
    try {
      const doc = await uploadDocument(file, 'reel_video');
      await api(`/orgs/${orgId}/ads`, {
        body: {
          videoDocumentId: doc.id,
          caption: caption.trim() || undefined,
          linkUrl: linkUrl.trim() || undefined,
          linkLabel: linkLabel.trim() || undefined,
          rewardPoints,
          maxViews,
        },
      });
      onDone();
    } catch (err) {
      if (err instanceof ApiError && err.code === ERROR_CODES.PAYMENT_REQUIRED) {
        setPaymentNeeded(err.message);
        return;
      }
      setError(
        err instanceof ApiError && err.fieldErrors.length
          ? err.fieldErrors.map((f) => f.message).join(' ')
          : err instanceof Error
            ? err.message
            : 'Could not create the ad.',
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card title="New sponsored reel">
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
          <Field id="ad-caption" label="Caption">
            <Textarea
              id="ad-caption"
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              maxLength={E.captionMax}
              rows={3}
            />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="ad-link" label="Link (optional)" hint="Where the button sends people.">
              <Input
                id="ad-link"
                type="url"
                inputMode="url"
                placeholder="https://"
                value={linkUrl}
                onChange={(e) => setLinkUrl(e.target.value)}
              />
            </Field>
            <Field id="ad-link-label" label="Button text (optional)">
              <Input
                id="ad-link-label"
                maxLength={40}
                placeholder="Learn more"
                value={linkLabel}
                onChange={(e) => setLinkLabel(e.target.value)}
              />
            </Field>
            <Field
              id="ad-points"
              label="Points per view"
              hint={`${E.rewardPointsMin} to ${E.rewardPointsMax}`}
            >
              <Input
                id="ad-points"
                type="number"
                min={E.rewardPointsMin}
                max={E.rewardPointsMax}
                value={rewardPoints}
                onChange={(e) => setRewardPoints(Number(e.target.value))}
              />
            </Field>
            <Field id="ad-views" label="Paid views" hint="The ad ends when these are used.">
              <Input
                id="ad-views"
                type="number"
                min={E.maxViewsMin}
                max={E.maxViewsMax}
                value={maxViews}
                onChange={(e) => setMaxViews(Number(e.target.value))}
              />
            </Field>
          </div>
          <p className="rounded-xl bg-muted p-3 text-sm">
            Budget: <strong>{(rewardPoints * maxViews || 0).toLocaleString()} points</strong> given
            to viewers. NearFeeds reviews each ad before it runs.
          </p>
          {error ? <Alert tone="danger">{error}</Alert> : null}
          {paymentNeeded ? (
            <PaymentRequired orgId={orgId} kind="sponsored_ad" message={paymentNeeded} />
          ) : null}
          <div className="flex gap-2">
            <Button type="submit" disabled={busy}>
              {busy ? 'Uploading…' : 'Send for review'}
            </Button>
            <Button type="button" variant="ghost" onClick={onCancel}>
              Cancel
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
