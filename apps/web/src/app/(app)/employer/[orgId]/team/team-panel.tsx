'use client';

import { Alert, Badge, Button, Card, Field, Input, Select } from '@nearfeeds/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { ApiError, api } from '../../../../../lib/api-client';
import type { Invitation, Member, Role } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';

type Message = { tone: 'success' | 'danger'; text: string } | null;
const errorText = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong.');

export function TeamPanel() {
  const { org, readOnly, reload: reloadOrg } = useOrg();
  const router = useRouter();
  const members = useApi<Member[]>(`/orgs/${org.id}/members`);
  const invitations = useApi<Invitation[]>(`/orgs/${org.id}/invitations`);
  const roles = useApi<Role[]>(`/orgs/${org.id}/roles`);
  const [message, setMessage] = useState<Message>(null);

  const assignable = (roles.data ?? []).filter((r) => r.key !== 'owner');

  const run = async (fn: () => Promise<unknown>, success: string, after?: () => void) => {
    setMessage(null);
    try {
      await fn();
      setMessage({ tone: 'success', text: success });
      after?.();
      return true;
    } catch (e) {
      setMessage({ tone: 'danger', text: errorText(e) });
      return false;
    }
  };

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}

      <Card title="Members">
        {members.error ? <Alert tone="danger">{members.error.message}</Alert> : null}
        <ul className="divide-y divide-border">
          {members.data?.map((m) => {
            const isOwner = m.roles.some((r) => r.key === 'owner');
            const isMe = m.id === org.me.memberId;
            return (
              <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                <div className="text-sm">
                  <p className="font-medium">
                    {m.user.fullName}
                    {isMe ? <span className="text-muted-foreground"> (you)</span> : null}
                  </p>
                  <p className="text-muted-foreground">{m.user.email ?? m.user.phone}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {isOwner ? (
                    <Badge tone="success">Owner</Badge>
                  ) : (
                    <Select
                      className="h-9 w-48"
                      aria-label={`Role of ${m.user.fullName}`}
                      disabled={readOnly}
                      value={m.roles[0]?.id ?? ''}
                      onChange={(e) =>
                        void run(
                          () =>
                            api(`/orgs/${org.id}/members/${m.id}/roles`, {
                              method: 'PUT',
                              body: { roleIds: [e.target.value] },
                            }),
                          `${m.user.fullName}'s role was changed.`,
                          members.reload,
                        )
                      }
                    >
                      {assignable.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.name}
                        </option>
                      ))}
                    </Select>
                  )}
                  {!isOwner ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={readOnly}
                      onClick={() =>
                        void run(
                          () => api(`/orgs/${org.id}/members/${m.id}`, { method: 'DELETE' }),
                          isMe ? 'You left the organization.' : `${m.user.fullName} was removed.`,
                          isMe
                            ? () => router.push('/employer')
                            : () => {
                                members.reload();
                                reloadOrg();
                              },
                        )
                      }
                    >
                      {isMe ? 'Leave' : 'Remove'}
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      </Card>

      {readOnly ? null : (
        <InviteCard
          orgId={org.id}
          roles={assignable}
          onInvited={(email) => {
            setMessage({ tone: 'success', text: `Invitation sent to ${email}.` });
            invitations.reload();
          }}
        />
      )}

      <Card title="Pending invitations" description="Invitation links expire after 7 days.">
        {invitations.data?.length ? (
          <ul className="divide-y divide-border">
            {invitations.data.map((inv) => (
              <li
                key={inv.id}
                className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm"
              >
                <div>
                  <p className="font-medium">{inv.email}</p>
                  <p className="text-muted-foreground">
                    {inv.role.name} · invited by {inv.invitedBy.fullName} · expires{' '}
                    {new Date(inv.expiresAt).toLocaleDateString('en-GB')}
                  </p>
                </div>
                {readOnly ? null : (
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      void run(
                        () => api(`/orgs/${org.id}/invitations/${inv.id}`, { method: 'DELETE' }),
                        'Invitation revoked.',
                        invitations.reload,
                      )
                    }
                  >
                    Revoke
                  </Button>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-muted-foreground">No pending invitations.</p>
        )}
      </Card>

      <RolesCard roles={roles.data ?? []} />

      {org.me.isOwner && !readOnly && (members.data?.length ?? 0) > 1 ? (
        <TransferCard
          orgId={org.id}
          candidates={(members.data ?? []).filter((m) => m.id !== org.me.memberId)}
          onDone={() => {
            setMessage({ tone: 'success', text: 'Ownership transferred.' });
            members.reload();
            reloadOrg();
          }}
        />
      ) : null}
    </div>
  );
}

function InviteCard({
  orgId,
  roles,
  onInvited,
}: {
  orgId: string;
  roles: Role[];
  onInvited: (email: string) => void;
}) {
  const [email, setEmail] = useState('');
  const [roleId, setRoleId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const chosen = roleId || roles.find((r) => r.key === 'recruiter')?.id || roles[0]?.id || '';

  const invite = async () => {
    setError(null);
    setPending(true);
    try {
      await api(`/orgs/${orgId}/invitations`, { body: { email, roleId: chosen } });
      onInvited(email);
      setEmail('');
    } catch (e) {
      setError(e instanceof ApiError && e.fieldErrors[0] ? e.fieldErrors[0].message : errorText(e));
    } finally {
      setPending(false);
    }
  };

  return (
    <Card
      title="Invite a colleague"
      description="They get an email with a link to join. They need a NearFeeds account with the same email."
    >
      <div className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-[1fr_14rem_auto] sm:items-end">
          <Field id="invite-email" label="Email">
            <Input
              id="invite-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </Field>
          <Field id="invite-role" label="Role">
            <Select id="invite-role" value={chosen} onChange={(e) => setRoleId(e.target.value)}>
              {roles.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.name}
                </option>
              ))}
            </Select>
          </Field>
          <Button onClick={() => void invite()} disabled={pending || !email}>
            Send invitation
          </Button>
        </div>
      </div>
    </Card>
  );
}

function RolesCard({ roles }: { roles: Role[] }) {
  return (
    <Card title="Roles" description="What each role can do in this organization.">
      <ul className="divide-y divide-border">
        {roles.map((r) => (
          <li key={r.id} className="py-3 text-sm">
            <p className="font-medium">
              {r.name} {r.isSystem ? null : <Badge>Custom</Badge>}
            </p>
            {r.description ? <p className="text-muted-foreground">{r.description}</p> : null}
            <p className="mt-1 text-xs text-muted-foreground">{r.permissions.join(', ')}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function TransferCard({
  orgId,
  candidates,
  onDone,
}: {
  orgId: string;
  candidates: Member[];
  onDone: () => void;
}) {
  const [memberId, setMemberId] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);

  const transfer = async () => {
    setError(null);
    try {
      await api(`/orgs/${orgId}/ownership`, { body: { memberId, password } });
      setPassword('');
      onDone();
    } catch (e) {
      setError(errorText(e));
    }
  };

  return (
    <Card
      title="Transfer ownership"
      description="The new owner gets full control. You stay on the team as an admin."
    >
      <div className="space-y-4">
        {error ? <Alert tone="danger">{error}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <Field id="transfer-member" label="New owner">
            <Select
              id="transfer-member"
              value={memberId}
              onChange={(e) => setMemberId(e.target.value)}
            >
              <option value="">Choose a member</option>
              {candidates.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.user.fullName}
                </option>
              ))}
            </Select>
          </Field>
          <Field id="transfer-password" label="Your password">
            <Input
              id="transfer-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </Field>
          <Button
            variant="outline"
            disabled={!memberId || !password}
            onClick={() => void transfer()}
          >
            Transfer
          </Button>
        </div>
      </div>
    </Card>
  );
}
