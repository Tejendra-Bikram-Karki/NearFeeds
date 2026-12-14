'use client';

import { Alert, Badge, Button, Card, Field, Input, Select } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { VerificationBadge } from '../../../../components/verification-badge';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useAdminOverview } from '../admin-shell';

interface AdminOrg {
  id: string;
  slug: string;
  name: string;
  status: 'active' | 'suspended' | 'closed';
  verification: 'unverified' | 'pending' | 'verified' | 'rejected';
  createdAt: string;
  _count: { members: number; branches: number };
}

/** Every organization, with search and filters; suspend or reactivate with a reason. */
export function OrganizationsAdmin() {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '', verification: '' });
  const params = new URLSearchParams({ limit: '100' });
  if (filters.q) params.set('q', filters.q);
  if (filters.status) params.set('status', filters.status);
  if (filters.verification) params.set('verification', filters.verification);
  const orgs = useApi<AdminOrg[]>(`/admin/organizations?${params.toString()}`);
  const overview = useAdminOverview();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  return (
    <div className="space-y-5">
      <form
        className="grid gap-2 sm:grid-cols-[1fr_auto_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: q.trim() }));
        }}
      >
        <Input
          aria-label="Search organizations"
          placeholder="Name, link name or PAN"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          aria-label="Status"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="suspended">Suspended</option>
        </Select>
        <Select
          aria-label="Verification"
          value={filters.verification}
          onChange={(e) => setFilters((f) => ({ ...f, verification: e.target.value }))}
        >
          <option value="">Any verification</option>
          <option value="verified">Business Verified</option>
          <option value="pending">Waiting for review</option>
          <option value="unverified">Not verified</option>
          <option value="rejected">Declined</option>
        </Select>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {orgs.error ? <Alert tone="danger">{orgs.error.message}</Alert> : null}
      {orgs.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No organizations match.</p>
        </Card>
      ) : null}
      <ul className="space-y-3">
        {orgs.data?.map((org) => (
          <li key={org.id}>
            <OrgRow
              org={org}
              onDone={(text) => {
                setMessage({ tone: 'success', text });
                orgs.reload();
                overview.reload();
              }}
              onError={(text) => setMessage({ tone: 'danger', text })}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

function OrgRow({
  org,
  onDone,
  onError,
}: {
  org: AdminOrg;
  onDone: (text: string) => void;
  onError: (text: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState(false);
  const suspended = org.status === 'suspended';

  const setStatus = async () => {
    setPending(true);
    try {
      await api(`/admin/organizations/${org.id}/status`, {
        body: { status: suspended ? 'active' : 'suspended', reason },
      });
      onDone(suspended ? `${org.name} is active again.` : `${org.name} is suspended.`);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not change the status.');
      setPending(false);
    }
  };

  return (
    <Card>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <p className="flex flex-wrap items-center gap-2">
            <Link
              href={`/companies/${org.slug}` as Route}
              className="font-semibold hover:underline"
            >
              {org.name}
            </Link>
            <VerificationBadge status={org.verification} />
            {suspended ? <Badge tone="danger">Suspended</Badge> : null}
          </p>
          <p className="text-sm text-muted-foreground">
            {org._count.members} {org._count.members === 1 ? 'member' : 'members'} ·{' '}
            {org._count.branches} {org._count.branches === 1 ? 'branch' : 'branches'} · joined{' '}
            {new Date(org.createdAt).toLocaleDateString('en-GB')}
          </p>
        </div>
        {!editing ? (
          <Button size="sm" variant="outline" onClick={() => setEditing(true)}>
            {suspended ? 'Reactivate' : 'Suspend'}
          </Button>
        ) : null}
      </div>
      {editing ? (
        <div className="mt-4 space-y-3 border-t border-border pt-4">
          <Field
            id={`org-reason-${org.id}`}
            label={suspended ? 'Why reactivate it?' : 'Why suspend it?'}
            hint={
              suspended
                ? undefined
                : 'Members can still sign in but cannot change anything while suspended.'
            }
          >
            <Input
              id={`org-reason-${org.id}`}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          <div className="flex gap-2">
            <Button disabled={pending || reason.trim().length < 3} onClick={() => void setStatus()}>
              {suspended ? 'Reactivate' : 'Suspend'}
            </Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </Card>
  );
}
