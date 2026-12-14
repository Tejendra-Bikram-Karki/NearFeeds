'use client';

import { Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { OrganizationForm } from '../../../../components/organization-form';
import { api } from '../../../../lib/api-client';

export function NewOrganization() {
  const router = useRouter();
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Create an organization</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          You become its owner. You can add branches and invite your team next.
        </p>
      </div>
      <Card>
        <OrganizationForm
          submitLabel="Create organization"
          onSubmit={async (values) => {
            const res = await api<{ data: { id: string } }>('/orgs', { body: values });
            router.push(`/employer/${res.data.id}` as Route);
          }}
        />
      </Card>
    </div>
  );
}
