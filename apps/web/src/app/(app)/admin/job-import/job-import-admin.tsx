'use client';

import {
  COUNTRY_CODES,
  countryName,
  JOB_IMPORT_FEEDS_MAX,
  JOB_IMPORT_HOURS,
  JOB_IMPORT_KEEP_DAYS,
  PLATFORM_PERMISSIONS as P,
  type JobImportState,
  type JobImportStatus,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Select } from '@nearfeeds/ui';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Switch } from '../../../../components/switch';
import { ApiError, api, friendlyError } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useCan } from '../admin-shell';
import { dateTime, type Tone } from '../admin-ui';

interface Feed {
  id: string;
  name: string;
  url: string;
  enabled: boolean;
  permission: boolean;
}
interface Config {
  enabled: boolean;
  startsAt: string | null;
  endsAt: string | null;
  everyHours: number;
  maxPerSource: number;
  country: string;
  himalayas: { enabled: boolean };
  reliefweb: { enabled: boolean; appName: string };
  feeds: Feed[];
}
interface JobImport {
  config: Config;
  state: JobImportState;
  status: JobImportStatus | null;
  live: number;
  pending: boolean;
}

const STATE: Record<JobImportState, { label: string; tone: Tone }> = {
  on: { label: 'Running', tone: 'success' },
  scheduled: { label: 'Waiting to start', tone: 'warning' },
  ended: { label: 'Ended', tone: 'neutral' },
  off: { label: 'Stopped', tone: 'neutral' },
};

/** ISO time to the local value a datetime-local input shows, and back. */
const toLocal = (iso: string | null) => {
  if (!iso) return '';
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16);
};
const toIso = (local: string) => (local ? new Date(local).toISOString() : null);

/** Start, stop and schedule jobs coming in from other sites. */
export function JobImportAdmin() {
  const can = useCan();
  const allowed = can(P.SETTINGS_MANAGE);
  const loaded = useApi<JobImport>(allowed ? '/admin/job-import' : null);
  const { reload } = loaded;
  const [edited, setEdited] = useState<Config | null>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);

  const pending = loaded.data?.pending ?? false;
  useEffect(() => {
    if (!pending) return;
    const timer = setInterval(reload, 5_000);
    return () => clearInterval(timer);
  }, [pending, reload]);

  if (!allowed) return <Alert tone="info">Your role cannot change platform settings.</Alert>;
  if (!loaded.data) {
    return loaded.error ? (
      <Alert tone="danger">{loaded.error.message}</Alert>
    ) : (
      <p className="text-sm text-muted-foreground">Loading...</p>
    );
  }

  const { state, status, live } = loaded.data;
  const c = edited ?? loaded.data.config;
  const set = (patch: Partial<Config>) => setEdited({ ...c, ...patch });
  const setFeed = (id: string, patch: Partial<Feed>) =>
    set({ feeds: c.feeds.map((f) => (f.id === id ? { ...f, ...patch } : f)) });

  const act = async (run: () => Promise<unknown>, done: string) => {
    setBusy(true);
    setMessage(null);
    setFieldErrors({});
    try {
      await run();
      setEdited(null);
      setConfirmClear(false);
      setMessage({ tone: 'success', text: done });
      reload();
    } catch (e) {
      if (e instanceof ApiError) {
        setFieldErrors(Object.fromEntries(e.fieldErrors.map((f) => [f.path, f.message])));
      }
      setMessage({ tone: 'danger', text: friendlyError(e, 'Could not save.') });
    } finally {
      setBusy(false);
    }
  };
  const save = (config: Config, done: string) =>
    act(() => api('/admin/job-import', { method: 'PUT', body: config }), done);

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <Card
        title={
          <span className="flex items-center gap-2">
            Jobs from other sites <Badge tone={STATE[state].tone}>{STATE[state].label}</Badge>
          </span>
        }
        description="Brings open jobs in on a schedule so visitors always have something to browse. Each job credits its source, and people apply there."
        actions={
          <div className="flex flex-wrap gap-2">
            {state === 'on' ? (
              <Button
                variant="outline"
                disabled={busy || pending || edited !== null}
                onClick={() =>
                  void act(
                    () => api('/admin/job-import/run', { method: 'POST' }),
                    'Import requested. It starts within a minute.',
                  )
                }
              >
                {pending ? 'Importing...' : 'Import now'}
              </Button>
            ) : null}
            {c.enabled && loaded.data.config.enabled ? (
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => void save({ ...c, enabled: false }, 'Job imports stopped.')}
              >
                Stop imports
              </Button>
            ) : (
              <Button
                disabled={busy}
                onClick={() =>
                  void save(
                    { ...c, enabled: true },
                    c.startsAt && new Date(c.startsAt) > new Date()
                      ? `Job imports start on ${dateTime(c.startsAt)}.`
                      : 'Job imports started. The first jobs appear in a minute or two.',
                  )
                }
              >
                Start imports
              </Button>
            )}
          </div>
        }
      >
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-muted px-4 py-3 text-sm">
          <p>
            <strong>{live}</strong> imported {live === 1 ? 'job is' : 'jobs are'} live.{' '}
            <span className="text-muted-foreground">
              A job leaves when it closes at its source, and within {JOB_IMPORT_KEEP_DAYS} days
              after imports stop.
            </span>
          </p>
          {live ? (
            confirmClear ? (
              <span className="flex flex-wrap items-center gap-2">
                Stop imports and hide all {live}?
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() =>
                    void act(
                      () => api('/admin/job-import/clear', { method: 'POST' }),
                      'Imports stopped and all imported jobs taken down.',
                    )
                  }
                >
                  Yes, take them down
                </Button>
                <Button size="sm" variant="ghost" onClick={() => setConfirmClear(false)}>
                  Cancel
                </Button>
              </span>
            ) : (
              <Button size="sm" variant="outline" onClick={() => setConfirmClear(true)}>
                Take them all down now
              </Button>
            )
          ) : null}
        </div>
        {status ? (
          <div className="mt-4">
            <p className="text-sm font-medium">Last import: {dateTime(status.finishedAt)}</p>
            <ul className="mt-2 divide-y divide-border rounded-lg border border-border text-sm">
              {status.results.map((r) => (
                <li key={r.source} className="flex flex-wrap justify-between gap-x-4 px-3 py-2">
                  <span className="font-medium">{r.name}</span>
                  <span className={r.ok ? 'text-muted-foreground' : 'text-danger'}>
                    {r.ok
                      ? `${r.added} added, ${r.refreshed} refreshed, ${r.closed} closed, ${r.skipped} skipped`
                      : r.message}
                  </span>
                  {r.ok && r.message ? (
                    <span className="w-full text-xs text-muted-foreground">{r.message}</span>
                  ) : null}
                </li>
              ))}
              {status.results.length === 0 ? (
                <li className="px-3 py-2 text-muted-foreground">No source was switched on.</li>
              ) : null}
            </ul>
          </div>
        ) : null}
      </Card>

      <form
        className="space-y-6"
        onSubmit={(e) => {
          e.preventDefault();
          void save(c, 'Saved.');
        }}
      >
        <Card title="Schedule" description="Leave a date empty to start at once or never stop.">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <Field id="ji-start" label="Start on (optional)" error={fieldErrors['startsAt']}>
              <Input
                id="ji-start"
                type="datetime-local"
                value={toLocal(c.startsAt)}
                onChange={(e) => set({ startsAt: toIso(e.target.value) })}
              />
            </Field>
            <Field id="ji-end" label="Stop on (optional)" error={fieldErrors['endsAt']}>
              <Input
                id="ji-end"
                type="datetime-local"
                value={toLocal(c.endsAt)}
                onChange={(e) => set({ endsAt: toIso(e.target.value) })}
              />
            </Field>
            <Field id="ji-every" label="Import">
              <Select
                id="ji-every"
                value={c.everyHours}
                onChange={(e) => set({ everyHours: Number(e.target.value) })}
              >
                {JOB_IMPORT_HOURS.map((h) => (
                  <option key={h} value={h}>
                    {h === 24 ? 'Once a day' : `Every ${h} hours`}
                  </option>
                ))}
              </Select>
            </Field>
            <Field id="ji-max" label="Most jobs from each source">
              <Select
                id="ji-max"
                value={c.maxPerSource}
                onChange={(e) => set({ maxPerSource: Number(e.target.value) })}
              >
                {[...new Set([20, 60, 100, 200, c.maxPerSource])]
                  .sort((a, b) => a - b)
                  .map((n) => (
                    <option key={n} value={n}>
                      Up to {n}
                    </option>
                  ))}
              </Select>
            </Field>
            <Field id="ji-country" label="Jobs for people in">
              <Select
                id="ji-country"
                value={c.country}
                onChange={(e) => set({ country: e.target.value })}
              >
                {COUNTRY_CODES.map((code) => (
                  <option key={code} value={code}>
                    {countryName(code)}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
        </Card>

        <Card
          title="Sources"
          description="Himalayas lets job boards show its jobs with credit. ReliefWeb decides when it approves your app name."
        >
          <ul className="divide-y divide-border">
            <li className="flex items-start justify-between gap-4 pb-4">
              <div>
                <p id="ji-himalayas" className="font-medium">
                  Himalayas
                </p>
                <p className="text-sm text-muted-foreground">
                  Remote jobs open to people in {countryName(c.country)}. Works straight away.
                </p>
              </div>
              <Switch
                aria-labelledby="ji-himalayas"
                checked={c.himalayas.enabled}
                onChange={(enabled) => set({ himalayas: { enabled } })}
              />
            </li>
            <li className="space-y-3 pt-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p id="ji-reliefweb" className="font-medium">
                    ReliefWeb
                  </p>
                  <p className="text-sm text-muted-foreground">
                    NGO and UN jobs based in {countryName(c.country)}. Free, but ReliefWeb must
                    approve an app name first.{' '}
                    <a
                      href="https://apidoc.reliefweb.int/"
                      target="_blank"
                      rel="noopener"
                      className="font-medium text-primary underline"
                    >
                      Ask for one
                    </a>
                    .
                  </p>
                </div>
                <Switch
                  aria-labelledby="ji-reliefweb"
                  checked={c.reliefweb.enabled}
                  onChange={(enabled) => set({ reliefweb: { ...c.reliefweb, enabled } })}
                />
              </div>
              <Field
                id="ji-appname"
                label="Approved app name"
                error={fieldErrors['reliefweb.appName']}
                className="max-w-sm"
              >
                <Input
                  id="ji-appname"
                  value={c.reliefweb.appName}
                  onChange={(e) => set({ reliefweb: { ...c.reliefweb, appName: e.target.value } })}
                />
              </Field>
            </li>
          </ul>
        </Card>

        <Card
          title="Partner feeds"
          description="Merojob, Kumari Job and similar portals do not allow copying without written permission. Once a site agrees, ask for its job feed (RSS, XML or JSON) and add the address here."
        >
          <ul className="space-y-4">
            {c.feeds.map((f, i) => (
              <li key={f.id} className="space-y-3 rounded-xl border border-border p-4">
                <div className="grid gap-3 sm:grid-cols-[14rem_1fr]">
                  <Field
                    id={`feed-name-${f.id}`}
                    label="Site name"
                    error={fieldErrors[`feeds.${i}.name`]}
                  >
                    <Input
                      id={`feed-name-${f.id}`}
                      value={f.name}
                      maxLength={80}
                      onChange={(e) => setFeed(f.id, { name: e.target.value })}
                    />
                  </Field>
                  <Field
                    id={`feed-url-${f.id}`}
                    label="Feed address"
                    error={fieldErrors[`feeds.${i}.url`]}
                  >
                    <Input
                      id={`feed-url-${f.id}`}
                      type="url"
                      placeholder="https://"
                      value={f.url}
                      onChange={(e) => setFeed(f.id, { url: e.target.value })}
                    />
                  </Field>
                </div>
                <label className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4"
                    checked={f.permission}
                    onChange={(e) => setFeed(f.id, { permission: e.target.checked })}
                  />
                  This site allows NearFeeds to show its jobs
                </label>
                {fieldErrors[`feeds.${i}.permission`] ? (
                  <p className="text-sm text-danger">{fieldErrors[`feeds.${i}.permission`]}</p>
                ) : null}
                <div className="flex items-center justify-between gap-3">
                  <span className="flex items-center gap-2 text-sm">
                    <Switch
                      aria-label={`Import from ${f.name || 'this feed'}`}
                      checked={f.enabled}
                      onChange={(enabled) => setFeed(f.id, { enabled })}
                    />
                    {f.enabled ? 'On' : 'Off'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => set({ feeds: c.feeds.filter((x) => x.id !== f.id) })}
                  >
                    Remove
                  </Button>
                </div>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="outline"
            className={c.feeds.length ? 'mt-4' : undefined}
            disabled={c.feeds.length >= JOB_IMPORT_FEEDS_MAX}
            onClick={() =>
              set({
                feeds: [
                  ...c.feeds,
                  {
                    id: crypto.randomUUID(),
                    name: '',
                    url: '',
                    enabled: true,
                    permission: false,
                  },
                ],
              })
            }
          >
            Add a partner feed
          </Button>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={busy || !edited}>
            Save changes
          </Button>
          {edited ? (
            <Button type="button" variant="ghost" disabled={busy} onClick={() => setEdited(null)}>
              Undo
            </Button>
          ) : null}
          <Link href="/jobs" className="text-sm text-primary hover:underline">
            See jobs as visitors do
          </Link>
        </div>
      </form>
    </div>
  );
}
