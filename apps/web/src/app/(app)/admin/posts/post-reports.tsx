'use client';

import { POST_KIND_LABELS, type PostKind } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '@/lib/api-client';
import { timeAgo } from '@/lib/types';
import { useApi } from '@/lib/use-api';
import { useAdminOverview } from '../admin-shell';

interface ReportedPost {
  id: string;
  kind: PostKind;
  body: string;
  status: 'published' | 'removed';
  removedReason: string | null;
  createdAt: string;
  author: { id: string; name: string; email: string | null; status: string };
  area: string;
  reportCount: number;
  lastReportedAt: string | null;
  resolvedAt: string | null;
  reports: {
    id: string;
    reason: string;
    createdAt: string;
    reporter: { id: string; name: string };
  }[];
}

const REMOVE_REASONS = [
  'Scam or asks for money to get a job',
  'Spam or unrelated advertising',
  'Harassment, hate or personal attacks',
  'Shares someone else’s private details',
];

/** Moderators review reported feed posts: keep them, or remove them with a reason. */
export function PostReports() {
  const params = useSearchParams();
  const router = useRouter();
  const status = params.get('status') === 'resolved' ? 'resolved' : 'open';
  const list = useApi<ReportedPost[]>(`/admin/feed/reports?status=${status}`);
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const done = (text: string) => {
    setMessage({ tone: 'success', text });
    list.reload();
    overview.reload();
  };

  return (
    <div className="space-y-5">
      <div
        role="tablist"
        aria-label="Report status"
        className="flex w-fit gap-1 rounded-lg bg-muted p-1"
      >
        {(['open', 'resolved'] as const).map((s) => (
          <button
            key={s}
            role="tab"
            type="button"
            aria-selected={s === status}
            onClick={() => {
              setMessage(null);
              router.replace(`/admin/posts?status=${s}` as Route);
            }}
            className={cn(
              'rounded-md px-3 py-1.5 text-sm font-medium',
              s === status
                ? 'bg-surface text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {s === 'open' ? 'Needs review' : 'Decided'}
            {s === 'open' && overview.data.posts?.reported
              ? ` (${overview.data.posts.reported})`
              : ''}
          </button>
        ))}
      </div>
      {status === 'open' ? (
        <p className="text-sm text-muted-foreground">
          Members reported these posts. Posts with the most reports come first. Removing a post
          hides it from the feed and tells the author why, in the app and by email.
        </p>
      ) : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {list.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">
            {status === 'open' ? 'No reported posts are waiting. 🎉' : 'No decisions yet.'}
          </p>
        </Card>
      ) : null}
      <ul className="space-y-4">
        {list.data?.map((post) => (
          <li key={post.id}>
            <ReportCard
              post={post}
              open={status === 'open'}
              onDone={done}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function ReportCard({
  post,
  open,
  onDone,
  onError,
}: {
  post: ReportedPost;
  open: boolean;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);

  const decide = async (action: 'remove' | 'keep') => {
    setBusy(true);
    try {
      await api(`/admin/feed/posts/${post.id}/decision`, {
        body: action === 'remove' ? { action, reason } : { action },
      });
      onDone(
        action === 'remove'
          ? 'Post removed and the author told why.'
          : 'Post kept. Reports closed.',
      );
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not save the decision.');
    } finally {
      setBusy(false);
    }
  };

  const reasons = [...new Set(post.reports.map((r) => r.reason))];

  return (
    <article className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="font-semibold">
            <Link
              href={`/admin/users/${post.author.id}` as Route}
              className="hover:text-primary hover:underline"
            >
              {post.author.name}
            </Link>
            {post.author.status === 'disabled' ? (
              <Badge tone="danger" className="ml-2">
                Disabled account
              </Badge>
            ) : null}
          </p>
          <p className="text-xs text-muted-foreground">
            {POST_KIND_LABELS[post.kind]} · 📍 {post.area} · posted {timeAgo(post.createdAt)}
          </p>
        </div>
        <div className="flex items-center gap-2">
          {open ? (
            <Badge tone="danger">
              {post.reportCount} {post.reportCount === 1 ? 'report' : 'reports'}
            </Badge>
          ) : post.status === 'removed' ? (
            <Badge tone="danger">Removed</Badge>
          ) : (
            <Badge tone="success">Kept</Badge>
          )}
        </div>
      </div>
      <blockquote className="mt-3 rounded-xl bg-muted px-4 py-3 text-sm whitespace-pre-wrap break-words">
        {post.body}
      </blockquote>
      {open ? (
        <div className="mt-3">
          <p className="text-xs font-medium text-muted-foreground">Why members reported it</p>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {reasons.map((r) => (
              <span key={r} className="rounded-full bg-danger-soft px-2.5 py-1 text-xs text-danger">
                {r}
              </span>
            ))}
          </div>
        </div>
      ) : post.removedReason ? (
        <p className="mt-3 text-sm">
          <span className="text-muted-foreground">Reason given: </span>
          {post.removedReason}
        </p>
      ) : null}

      {open ? (
        removing ? (
          <div className="mt-4 space-y-3 border-t border-border pt-4">
            <p className="text-sm font-medium">Reason the author will see</p>
            <div className="flex flex-wrap gap-2">
              {REMOVE_REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={cn(
                    'rounded-full border px-3 py-1.5 text-sm',
                    reason === r
                      ? 'border-primary bg-primary-soft text-primary'
                      : 'border-border hover:border-primary',
                  )}
                >
                  {r}
                </button>
              ))}
            </div>
            <label htmlFor={`reason-${post.id}`} className="sr-only">
              Reason the author will see
            </label>
            <textarea
              id={`reason-${post.id}`}
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Or write your own reason"
              className="w-full rounded-xl border border-border px-3 py-2 text-sm focus:border-primary focus:outline-none"
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                className="bg-danger hover:bg-danger/90"
                disabled={busy || reason.trim().length < 3}
                onClick={() => void decide('remove')}
              >
                Remove post
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setRemoving(false)}>
                Cancel
              </Button>
            </div>
          </div>
        ) : (
          <div className="mt-4 flex gap-2 border-t border-border pt-4">
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void decide('keep')}>
              Keep post
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="text-danger"
              onClick={() => setRemoving(true)}
            >
              Remove…
            </Button>
          </div>
        )
      ) : null}
    </article>
  );
}
