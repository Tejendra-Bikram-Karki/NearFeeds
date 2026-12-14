'use client';

import { LABELS } from '@nearfeeds/constants';
import { Alert, Button, Card, buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApplicationStatusBadge } from '../../../components/application-status';
import { ApiError, api } from '../../../lib/api-client';
import type { MyApplication } from '../../../lib/types';
import { useApi } from '../../../lib/use-api';

const day = (iso: string) => new Date(iso).toLocaleDateString('en-GB');

/** The jobs I applied to, newest first, with their status. */
export function ApplicationsList() {
  const list = useApi<MyApplication[]>('/me/applications?limit=100');
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  const withdraw = async (app: MyApplication) => {
    setMessage(null);
    try {
      await api(`/me/applications/${app.id}/withdraw`, { method: 'POST' });
      setMessage({ tone: 'success', text: `Application to ${app.job.title} withdrawn.` });
      list.reload();
    } catch (e) {
      setMessage({
        tone: 'danger',
        text: e instanceof ApiError ? e.message : 'Could not withdraw. Please try again.',
      });
    } finally {
      setConfirming(null);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My applications</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Jobs you applied to. Employers see your profile as it was when you applied.
        </p>
      </div>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {!list.data && !list.error ? (
        <p className="text-sm text-muted-foreground">Loading...</p>
      ) : null}
      {list.data && list.data.length === 0 ? (
        <Card title="No applications yet">
          <p className="text-sm text-muted-foreground">
            Find a job near you and apply from its page.
          </p>
          <Link href="/jobs" className={`${buttonVariants()} mt-4`}>
            Find jobs
          </Link>
        </Card>
      ) : null}
      <ul className="space-y-3">
        {list.data?.map((app) => (
          <li key={app.id}>
            <Card>
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <Link
                    href={`/jobs/${app.job.id}` as Route}
                    className="font-semibold hover:underline"
                  >
                    {app.job.title}
                  </Link>
                  <p className="text-sm">
                    {app.job.organization.name}
                    {app.job.area ? ` · ${app.job.area}` : ''}
                    {app.job.employmentType
                      ? ` · ${LABELS.employmentType[app.job.employmentType as keyof typeof LABELS.employmentType]}`
                      : ''}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    Applied {day(app.submittedAt)}
                    {app.withdrawnAt ? ` · withdrawn ${day(app.withdrawnAt)}` : ''}
                    {app.matchScore !== null ? ` · ${app.matchScore}% match` : ''}
                    {app.resumeFileName ? ` · sent ${app.resumeFileName}` : ' · no resume sent'}
                  </p>
                  {app.job.displayStatus !== 'published' && app.status !== 'withdrawn' ? (
                    <p className="text-sm text-muted-foreground">This job is no longer open.</p>
                  ) : null}
                </div>
                <ApplicationStatusBadge status={app.status} />
              </div>
              {app.coverNote ? (
                <p className="mt-3 whitespace-pre-line rounded-md bg-muted p-3 text-sm">
                  {app.coverNote}
                </p>
              ) : null}
              {app.canWithdraw ? (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  {confirming === app.id ? (
                    <>
                      <span className="text-sm">Withdraw this application?</span>
                      <Button size="sm" onClick={() => void withdraw(app)}>
                        Yes, withdraw
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => setConfirming(null)}>
                        Keep it
                      </Button>
                    </>
                  ) : (
                    <Button size="sm" variant="outline" onClick={() => setConfirming(app.id)}>
                      Withdraw
                    </Button>
                  )}
                </div>
              ) : null}
            </Card>
          </li>
        ))}
      </ul>
    </div>
  );
}
