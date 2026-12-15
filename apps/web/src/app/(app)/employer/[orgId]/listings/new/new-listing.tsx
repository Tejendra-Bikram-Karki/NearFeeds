'use client';

import { Card } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { ListingForm } from '../../../../../../components/listing-form';
import { api } from '../../../../../../lib/api-client';
import { useOrg } from '../../org-shell';

export function NewListing() {
  const { org, readOnly } = useOrg();
  const router = useRouter();
  return (
    <Card
      title="List your business"
      description="A shop, restaurant, stay, offer or tour. Saved as a draft; publish it from the next page."
    >
      <ListingForm
        orgId={org.id}
        disabled={readOnly}
        submitLabel="Save draft"
        onSubmit={async (body) => {
          const res = await api<{ data: { id: string } }>(`/orgs/${org.id}/listings`, { body });
          router.push(`/employer/${org.id}/listings/${res.data.id}` as Route);
        }}
      />
    </Card>
  );
}
