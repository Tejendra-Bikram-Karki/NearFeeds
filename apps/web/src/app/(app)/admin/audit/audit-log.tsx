'use client';

import { AUDIT_ACTIONS } from '@nearfeeds/constants';
import { Alert, Button, Card, Input, Select } from '@nearfeeds/ui';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { dateTime, words } from '../admin-ui';

interface Entry {
  id: string;
  action: string;
  actorUserId: string | null;
  organizationId: string | null;
  targetType: string | null;
  targetId: string | null;
  metadata: Record<string, unknown> | null;
  ipAddress?: string | null;
  occurredAt: string;
}

/** Every privileged action, newest first. The log cannot be edited or deleted. */
export function AuditLog() {
  const [action, setAction] = useState('');
  const [target, setTarget] = useState('');
  const [query, setQuery] = useState({ action: '', target: '' });
  const params = new URLSearchParams({ limit: '50' });
  if (query.action) params.set('action', query.action);
  if (query.target) params.set('targetId', query.target);
  const first = useApi<Entry[], { nextCursor: string | null }>(`/admin/audit-logs?${params}`);
  const [more, setMore] = useState<{ rows: Entry[]; cursor: string | null; key: string }>({
    rows: [],
    cursor: null,
    key: '',
  });
  const key = params.toString();
  const extra = more.key === key ? more : { rows: [], cursor: null, key };
  const rows = [...(first.data ?? []), ...extra.rows];
  const cursor = extra.rows.length ? extra.cursor : (first.meta?.nextCursor ?? null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const loadMore = async () => {
    if (!cursor) return;
    setLoading(true);
    setError(null);
    const sp = new URLSearchParams(params);
    sp.set('cursor', cursor);
    try {
      const res = await api<{ data: Entry[]; meta: { nextCursor: string | null } }>(
        `/admin/audit-logs?${sp}`,
      );
      setMore({ rows: [...extra.rows, ...res.data], cursor: res.meta.nextCursor, key });
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not load the log.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          setQuery({ action, target: target.trim() });
        }}
      >
        <Select
          aria-label="Action"
          className="w-auto"
          value={action}
          onChange={(e) => setAction(e.target.value)}
        >
          <option value="">Every action</option>
          {[...new Set(Object.values(AUDIT_ACTIONS))].sort().map((a) => (
            <option key={a} value={a}>
              {a}
            </option>
          ))}
        </Select>
        <Input
          aria-label="Target id"
          className="w-72"
          placeholder="Target id (job, order, user…)"
          value={target}
          onChange={(e) => setTarget(e.target.value)}
        />
        <Button type="submit" variant="outline">
          Filter
        </Button>
      </form>
      {(error ?? first.error) ? <Alert tone="danger">{error ?? first.error?.message}</Alert> : null}
      <Card>
        <ul className="divide-y divide-border text-sm">
          {rows.map((r) => (
            <li key={r.id} className="py-2">
              <div className="flex flex-wrap justify-between gap-2">
                <span className="font-medium">{words(r.action)}</span>
                <span className="text-xs text-muted-foreground">{dateTime(r.occurredAt)}</span>
              </div>
              <p className="text-xs text-muted-foreground">
                {r.targetType ? `${r.targetType} ${r.targetId ?? ''}` : ''}
                {r.actorUserId ? ` · by ${r.actorUserId}` : ' · by the system'}
              </p>
              {r.metadata && Object.keys(r.metadata).length ? (
                <pre className="mt-1 overflow-x-auto rounded bg-muted p-2 text-xs">
                  {JSON.stringify(r.metadata, null, 1)}
                </pre>
              ) : null}
            </li>
          ))}
          {first.data && rows.length === 0 ? (
            <li className="py-2 text-muted-foreground">Nothing logged.</li>
          ) : null}
        </ul>
        {cursor ? (
          <Button
            className="mt-3"
            variant="outline"
            disabled={loading}
            onClick={() => void loadMore()}
          >
            Load more
          </Button>
        ) : null}
      </Card>
    </div>
  );
}
