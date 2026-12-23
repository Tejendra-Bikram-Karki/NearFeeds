'use client';

import { Icon } from '@/components/icon';
import {
  PERMISSION_DESCRIPTIONS,
  PLATFORM_PERMISSIONS as P,
  PLATFORM_ROLES,
  type Permission,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Select, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useCan } from '../admin-shell';
import { day } from '../admin-ui';

interface StaffMember {
  id: string;
  fullName: string;
  email: string | null;
  status: string;
  mfaEnabled: boolean;
  roles: { key: string; name: string; since: string }[];
}

interface RoleRow {
  id: string;
  key: string;
  name: string;
  description: string | null;
  isSystem: boolean;
  permissions: string[];
  holders: number;
}

/** Permissions grouped by area, for the role editor. */
const GROUPS: { label: string; prefix: string[] }[] = [
  {
    label: 'People and organizations',
    prefix: [
      'platform.users',
      'platform.organizations',
      'platform.candidates',
      'platform.verification',
    ],
  },
  {
    label: 'Jobs, listings, ads and reports',
    prefix: ['platform.listings', 'platform.reports', 'platform.ads'],
  },
  {
    label: 'Money',
    prefix: ['platform.billing', 'platform.payments', 'platform.orders', 'platform.refunds'],
  },
  {
    label: 'Platform',
    prefix: [
      'platform.taxonomy',
      'platform.matching',
      'platform.content',
      'platform.settings',
      'platform.analytics',
      'platform.audit',
      'platform.support',
      'platform.roles',
    ],
  },
];

/** Staff accounts, their roles, and the roles themselves (system and custom). */
export function StaffAdmin() {
  const staff = useApi<StaffMember[]>('/admin/staff');
  const roles = useApi<RoleRow[]>('/admin/roles/detailed');
  const can = useCan();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const [editing, setEditing] = useState<RoleRow | 'new' | null>(null);

  const ok = (text: string) => {
    setMessage({ tone: 'success', text });
    staff.reload();
    roles.reload();
  };
  const fail = (e: unknown, fallback: string) =>
    setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : fallback });

  const revoke = async (member: StaffMember, roleKey: string) => {
    try {
      await api(`/admin/users/${member.id}/roles/${roleKey}`, { method: 'DELETE' });
      ok(`${member.fullName} no longer has that role.`);
    } catch (e) {
      fail(e, 'Could not remove the role.');
    }
  };

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      {can(P.ROLES_ASSIGN) ? (
        <AddStaff roles={roles.data ?? []} onDone={ok} onError={fail} />
      ) : null}

      <Card
        title="Staff"
        description="Everyone with a NearFeeds platform role. Staff must use two-factor sign-in."
      >
        {staff.error ? <Alert tone="danger">{staff.error.message}</Alert> : null}
        <ul className="divide-y divide-border">
          {staff.data?.map((m) => (
            <li
              key={m.id}
              className="flex flex-wrap items-start justify-between gap-3 py-3 text-sm"
            >
              <div>
                <Link
                  href={`/admin/users/${m.id}` as Route}
                  className="font-medium hover:underline"
                >
                  {m.fullName}
                </Link>
                <p className="text-muted-foreground">{m.email}</p>
                {!m.mfaEnabled ? (
                  <p className="text-xs text-warning">
                    Two-factor sign-in is off, so admin tools are locked for them.
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {m.roles.map((r) => (
                  <span key={r.key} className="inline-flex items-center gap-1">
                    <Badge
                      tone={r.key === PLATFORM_ROLES.SUPER_ADMIN ? 'info' : 'neutral'}
                      title={`Since ${day(r.since)}`}
                    >
                      {r.name}
                    </Badge>
                    {can(P.ROLES_ASSIGN) ? (
                      <button
                        type="button"
                        aria-label={`Remove ${r.name} from ${m.fullName}`}
                        className="text-xs text-muted-foreground hover:text-danger"
                        onClick={() => void revoke(m, r.key)}
                      >
                        <Icon name="x" />
                      </button>
                    ) : null}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </Card>

      <Card
        title="Roles"
        description="System roles follow the NearFeeds role matrix. Make custom roles for anything else."
        actions={
          can(P.ROLES_MANAGE) ? (
            <Button size="sm" onClick={() => setEditing('new')}>
              New role
            </Button>
          ) : null
        }
      >
        {editing ? (
          <RoleEditor
            role={editing === 'new' ? null : editing}
            onCancel={() => setEditing(null)}
            onSaved={(text) => {
              setEditing(null);
              ok(text);
            }}
            onError={(e) => fail(e, 'Could not save the role.')}
          />
        ) : null}
        <ul className="divide-y divide-border">
          {roles.data?.map((r) => (
            <li key={r.key} className="py-3 text-sm">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-medium">
                    {r.name}{' '}
                    {r.isSystem ? <Badge>System</Badge> : <Badge tone="info">Custom</Badge>}
                  </p>
                  {r.description ? <p className="text-muted-foreground">{r.description}</p> : null}
                  <p className="text-xs text-muted-foreground">
                    {r.holders} {r.holders === 1 ? 'person' : 'people'} · {r.permissions.length}{' '}
                    permissions
                  </p>
                </div>
                {can(P.ROLES_MANAGE) && !r.isSystem ? (
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => setEditing(r)}>
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger"
                      disabled={r.holders > 0}
                      title={r.holders > 0 ? 'Remove it from everyone first' : undefined}
                      onClick={async () => {
                        try {
                          await api(`/admin/roles/${r.key}`, { method: 'DELETE' });
                          ok(`The ${r.name} role was deleted.`);
                        } catch (e) {
                          fail(e, 'Could not delete the role.');
                        }
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                ) : null}
              </div>
              <details className="mt-1">
                <summary className="cursor-pointer text-xs text-primary">Permissions</summary>
                <ul className="mt-1 grid gap-0.5 text-xs text-muted-foreground sm:grid-cols-2">
                  {r.permissions.map((p) => (
                    <li key={p}>{PERMISSION_DESCRIPTIONS[p as Permission] ?? p}</li>
                  ))}
                </ul>
              </details>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

function AddStaff({
  roles,
  onDone,
  onError,
}: {
  roles: RoleRow[];
  onDone: (text: string) => void;
  onError: (e: unknown, fallback: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [roleKey, setRoleKey] = useState('');
  const [password, setPassword] = useState('');
  const [pending, setPending] = useState(false);
  const superAdmin = roleKey === PLATFORM_ROLES.SUPER_ADMIN;

  return (
    <Card title="Add a staff member" description="They need a confirmed NearFeeds account first.">
      <form
        className="grid gap-3 sm:grid-cols-3 sm:items-end"
        onSubmit={async (e) => {
          e.preventDefault();
          setPending(true);
          try {
            await api('/admin/staff', {
              body: { email, roleKey, confirmPassword: superAdmin ? password : undefined },
            });
            setEmail('');
            setPassword('');
            onDone(`${email} now has the role.`);
          } catch (err) {
            onError(err, 'Could not add them.');
          } finally {
            setPending(false);
          }
        }}
      >
        <Field id="staff-email" label="Email">
          <Input
            id="staff-email"
            type="email"
            required
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <Field id="staff-role" label="Role">
          <Select
            id="staff-role"
            required
            value={roleKey}
            onChange={(e) => setRoleKey(e.target.value)}
          >
            <option value="">Choose a role</option>
            {roles.map((r) => (
              <option key={r.key} value={r.key}>
                {r.name}
              </option>
            ))}
          </Select>
        </Field>
        {superAdmin ? (
          <Field id="staff-password" label="Your password">
            <Input
              id="staff-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
        ) : null}
        <Button type="submit" disabled={pending}>
          Give role
        </Button>
      </form>
    </Card>
  );
}

function RoleEditor({
  role,
  onCancel,
  onSaved,
  onError,
}: {
  role: RoleRow | null;
  onCancel: () => void;
  onSaved: (text: string) => void;
  onError: (e: unknown) => void;
}) {
  const [key, setKey] = useState(role?.key ?? '');
  const [name, setName] = useState(role?.name ?? '');
  const [description, setDescription] = useState(role?.description ?? '');
  const [perms, setPerms] = useState<string[]>(role?.permissions ?? []);
  const [pending, setPending] = useState(false);
  const all = Object.values(P) as string[];

  const save = async () => {
    setPending(true);
    try {
      if (role) {
        await api(`/admin/roles/${role.key}`, {
          method: 'PATCH',
          body: { name, description, permissions: perms },
        });
      } else {
        await api('/admin/roles', { body: { key, name, description, permissions: perms } });
      }
      onSaved(`The ${name} role was saved.`);
    } catch (e) {
      onError(e);
      setPending(false);
    }
  };

  return (
    <div className="mb-4 space-y-3 rounded-lg bg-muted p-4 text-sm">
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="role-name" label="Name">
          <Input
            id="role-name"
            value={name}
            onChange={(e) => {
              setName(e.target.value);
              if (!role)
                setKey(
                  e.target.value
                    .toLowerCase()
                    .replace(/[^a-z0-9]+/g, '_')
                    .replace(/^_+|_+$/g, '')
                    .slice(0, 48),
                );
            }}
          />
        </Field>
        <Field id="role-key" label="Key" hint="Used in the system; cannot change later.">
          <Input
            id="role-key"
            value={key}
            disabled={Boolean(role)}
            onChange={(e) => setKey(e.target.value)}
          />
        </Field>
      </div>
      <Field id="role-desc" label="What this role is for">
        <Textarea
          id="role-desc"
          rows={2}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
        />
      </Field>
      {GROUPS.map((g) => (
        <fieldset key={g.label}>
          <legend className="font-medium">{g.label}</legend>
          <div className="mt-1 grid gap-1 sm:grid-cols-2">
            {all
              .filter((p) => g.prefix.some((x) => p.startsWith(`${x}.`)))
              .map((p) => (
                <label key={p} className="flex items-start gap-2">
                  <input
                    type="checkbox"
                    className="mt-1"
                    checked={perms.includes(p)}
                    onChange={(e) =>
                      setPerms((prev) =>
                        e.target.checked ? [...prev, p] : prev.filter((x) => x !== p),
                      )
                    }
                  />
                  {PERMISSION_DESCRIPTIONS[p as Permission] ?? p}
                </label>
              ))}
          </div>
        </fieldset>
      ))}
      <div className="flex gap-2">
        <Button
          disabled={pending || !name || !key || perms.length === 0}
          onClick={() => void save()}
        >
          Save role
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
