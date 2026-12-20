'use client';

import { ApiError, api } from '@/lib/api-client';
import { Alert } from '@nearfeeds/ui';
import type { Route } from 'next';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';

/**
 * connectIPS sends every payer to the one address registered with NCHL. This
 * finds the payer's order and moves on to its usual return page, which checks
 * the payment with connectIPS.
 */
export function ConnectIpsReturn() {
  const { outcome } = useParams<{ outcome: string }>();
  const txnId = useSearchParams().get('TXNID');
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!txnId) return;
    api<{ data: { id: string; organizationId: string | null } }>(
      `/billing/connectips/${encodeURIComponent(txnId)}`,
    ).then(
      ({ data }) => {
        const base = data.organizationId
          ? `/employer/${data.organizationId}/billing`
          : '/my-events';
        const step = outcome === 'cancelled' ? 'cancelled' : 'return';
        router.replace(
          `${base}/orders/${data.id}/${step}/connectips?TXNID=${encodeURIComponent(txnId)}` as Route,
        );
      },
      (e: unknown) => setError(e instanceof ApiError ? e.message : 'Could not find this payment.'),
    );
  }, [outcome, router, txnId]);

  if (!txnId) return <Alert tone="danger">This payment link is missing its transaction.</Alert>;
  if (error) return <Alert tone="danger">{error}</Alert>;
  return <p className="text-sm text-muted-foreground">Checking your payment...</p>;
}
