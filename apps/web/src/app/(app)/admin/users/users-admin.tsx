'use client';

import { Alert, Badge, Button, Card, Input, Select } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { useApi } from '../../../../lib/use-api';

export interface AdminUser {
  id: string;
  fullName: string;
  email: string | null;
  phone: string | null;
  status: 'pending_verification' | 'active' | 'disabled';
  disabledReason: string | null;
  lastLoginAt: string | null;
  createdAt: string;
  platformRoles: string[];
}

export const USER_STATUS: Record<
  AdminUser['status'],
  { label: string; tone: 'success' | 'warning' | 'danger' }
> = {
  active: { label: 'Active', tone: 'success' },
  pending_verification: { label: 'Not confirmed', tone: 'warning' },
  disabled: { label: 'Disabled', tone: 'danger' },
};

/** Search people by name, email or phone, and open one to see their profile and access. */
export function UsersAdmin() {
  const [q, setQ] = useState('');
  const [filters, setFilters] = useState({ q: '', status: '' });
  const params = new URLSearchParams({ limit: '50' });
  if (filters.q) params.set('q', filters.q);
  if (filters.status) params.set('status', filters.status);
  const users = useApi<AdminUser[]>(`/admin/users?${params.toString()}`);

  return (
    <div className="space-y-5">
      <form
        className="grid gap-2 sm:grid-cols-[1fr_auto_auto]"
        onSubmit={(e) => {
          e.preventDefault();
          setFilters((f) => ({ ...f, q: q.trim() }));
        }}
      >
        <Input
          aria-label="Search users"
          placeholder="Name, email or phone"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          aria-label="Account status"
          value={filters.status}
          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value }))}
        >
          <option value="">Any status</option>
          <option value="active">Active</option>
          <option value="pending_verification">Not confirmed</option>
          <option value="disabled">Disabled</option>
        </Select>
        <Button type="submit" variant="outline">
          Search
        </Button>
      </form>
      {users.error ? <Alert tone="danger">{users.error.message}</Alert> : null}
      {users.data?.length === 0 ? (
        <Card>
          <p className="text-sm text-muted-foreground">No one matches.</p>
        </Card>
      ) : null}
      {users.data?.length ? (
        <Card>
          <ul className="-my-3 divide-y divide-border">
            {users.data.map((u) => (
              <li key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="min-w-0">
                  <Link
                    href={`/admin/users/${u.id}` as Route}
                    className="font-medium hover:underline"
                  >
                    {u.fullName}
                  </Link>
                  <p className="truncate text-sm text-muted-foreground">
                    {[u.email, u.phone].filter(Boolean).join(' · ')}
                  </p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {u.platformRoles.map((r) => (
                    <Badge key={r}>{r.replace(/_/g, ' ')}</Badge>
                  ))}
                  <Badge tone={USER_STATUS[u.status].tone}>{USER_STATUS[u.status].label}</Badge>
                </div>
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
    </div>
  );
}
