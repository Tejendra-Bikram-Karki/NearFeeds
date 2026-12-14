'use client';

import { Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { JobForm } from '../../../../../../components/job-form';
import { api } from '../../../../../../lib/api-client';
import { useOrg } from '../../org-shell';

export function NewJob() {
  const { org, readOnly } = useOrg();
  const router = useRouter();
  return (
    <Card
      title="Post a job"
      description="Saved as a draft. Publish it from the next page when it is ready."
    >
      <JobForm
        orgId={org.id}
        disabled={readOnly}
        submitLabel="Save draft"
        onSubmit={async (body) => {
          const res = await api<{ data: { id: string } }>(`/orgs/${org.id}/jobs`, { body });
          router.push(`/employer/${org.id}/jobs/${res.data.id}` as Route);
        }}
      />
    </Card>
  );
}
