'use client';

import { LABELS, ORGANIZATION_PERMISSIONS as O } from '@nearfeeds/constants';
import { Card } from '@nearfeeds/ui';
import { OrganizationForm } from '../../../../components/organization-form';
import { api } from '../../../../lib/api-client';
import { AiSettingsCard } from './ai-settings-card';
import { useOrg } from './org-shell';

export function OrgOverview() {
  const { org, reload, can, readOnly } = useOrg();
  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card title="Branches">
          <p className="text-2xl font-semibold">{org.branchCount}</p>
        </Card>
        <Card title="Team members">
          <p className="text-2xl font-semibold">{org.memberCount}</p>
        </Card>
        <Card title="Your roles">
          <p className="text-sm">{org.me.roles.map((r) => r.name).join(', ')}</p>
        </Card>
      </div>
      {can(O.PROFILE_MANAGE) ? <AiSettingsCard /> : null}
      {can(O.PROFILE_MANAGE) ? (
        <Card title="Organization details">
          <OrganizationForm
            key={org.verification}
            initial={org}
            disabled={readOnly}
            submitLabel="Save details"
            onSubmit={async (values) => {
              await api(`/orgs/${org.id}`, { method: 'PATCH', body: values });
              reload();
            }}
          />
        </Card>
      ) : (
        <Card title="Organization details">
          <dl className="grid gap-3 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-muted-foreground">Type</dt>
              <dd>
                {LABELS.organizationType[org.type as keyof typeof LABELS.organizationType] ??
                  org.type}
              </dd>
            </div>
            <div>
              <dt className="text-muted-foreground">Industry</dt>
              <dd>{org.industry ?? 'Not set'}</dd>
            </div>
          </dl>
          {org.description ? (
            <p className="mt-4 whitespace-pre-line text-sm">{org.description}</p>
          ) : null}
        </Card>
      )}
    </div>
  );
}
