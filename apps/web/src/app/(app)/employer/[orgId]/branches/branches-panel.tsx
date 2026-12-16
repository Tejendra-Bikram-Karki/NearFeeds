'use client';

import { ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input } from '@nearfeeds/ui';
import type { LocationInput } from '@nearfeeds/validation';
import { useState } from 'react';
import { LocationPicker } from '../../../../../components/location-picker';
import { api, friendlyError } from '../../../../../lib/api-client';
import { areaName, type Branch } from '../../../../../lib/types';
import { useApi } from '../../../../../lib/use-api';
import { useOrg } from '../org-shell';

export function BranchesPanel() {
  const { org, can, readOnly, reload: reloadOrg } = useOrg();
  const branches = useApi<Branch[]>(`/orgs/${org.id}/branches`);
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [isHeadquarters, setIsHeadquarters] = useState(false);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const editable = can(O.BRANCHES_MANAGE) && !readOnly;

  const refresh = () => {
    branches.reload();
    reloadOrg();
  };

  const run = async (fn: () => Promise<unknown>, success: string) => {
    setMessage(null);
    setPending(true);
    try {
      await fn();
      setMessage({ tone: 'success', text: success });
      refresh();
      return true;
    } catch (e) {
      setMessage({
        tone: 'danger',
        text: friendlyError(e, 'Something went wrong.'),
      });
      return false;
    } finally {
      setPending(false);
    }
  };

  const create = async (location: LocationInput) => {
    if (name.trim().length < 2) {
      setMessage({ tone: 'danger', text: 'Enter a branch name first.' });
      return;
    }
    const ok = await run(
      () =>
        api(`/orgs/${org.id}/branches`, {
          body: { name, phone: phone || undefined, isHeadquarters, location },
        }),
      'Branch added.',
    );
    if (ok) {
      setAdding(false);
      setName('');
      setPhone('');
      setIsHeadquarters(false);
    }
  };

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <Card
        title="Branches"
        description="Each branch is a workplace. Jobs will be posted at a branch so job seekers see how near it is."
        actions={
          editable && !adding ? (
            <Button size="sm" onClick={() => setAdding(true)}>
              Add a branch
            </Button>
          ) : null
        }
      >
        {branches.error ? <Alert tone="danger">{branches.error.message}</Alert> : null}
        {branches.data?.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No branches yet. Add your main office or shop first.
          </p>
        ) : null}
        <ul className="divide-y divide-border">
          {branches.data?.map((b) => (
            <li key={b.id} className="flex flex-wrap items-start justify-between gap-2 py-3">
              <div className="text-sm">
                <p className="flex items-center gap-2 font-medium">
                  {b.name}
                  {b.isHeadquarters ? <Badge tone="success">Head office</Badge> : null}
                  {b.isActive ? null : <Badge>Inactive</Badge>}
                </p>
                <p className="text-muted-foreground">{areaName(b.location)}</p>
                {b.phone ? <p className="text-muted-foreground">{b.phone}</p> : null}
              </div>
              {editable ? (
                <div className="flex flex-wrap gap-2">
                  {b.isHeadquarters ? null : (
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={pending}
                      onClick={() =>
                        void run(
                          () =>
                            api(`/orgs/${org.id}/branches/${b.id}`, {
                              method: 'PATCH',
                              body: { isHeadquarters: true },
                            }),
                          `${b.name} is now the head office.`,
                        )
                      }
                    >
                      Make head office
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      void run(
                        () =>
                          api(`/orgs/${org.id}/branches/${b.id}`, {
                            method: 'PATCH',
                            body: { isActive: !b.isActive },
                          }),
                        b.isActive ? 'Branch deactivated.' : 'Branch activated.',
                      )
                    }
                  >
                    {b.isActive ? 'Deactivate' : 'Activate'}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() =>
                      void run(
                        () => api(`/orgs/${org.id}/branches/${b.id}`, { method: 'DELETE' }),
                        'Branch removed.',
                      )
                    }
                  >
                    Remove
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      </Card>

      {adding ? (
        <Card title="New branch">
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field id="branch-name" label="Branch name">
                <Input
                  id="branch-name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="For example: Lakeside outlet"
                />
              </Field>
              <Field id="branch-phone" label="Phone (optional)">
                <Input
                  id="branch-phone"
                  type="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </Field>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={isHeadquarters}
                onChange={(e) => setIsHeadquarters(e.target.checked)}
                className="size-4 accent-primary"
              />
              This is the head office
            </label>
            <LocationPicker
              idPrefix="branch"
              submitLabel="Add branch"
              pending={pending}
              onSubmit={create}
            />
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}
    </div>
  );
}
