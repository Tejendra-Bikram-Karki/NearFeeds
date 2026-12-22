'use client';

import {
  type FxTable,
  PLATFORM_PERMISSIONS as P,
  type SectorPaymentRule,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Input, Select } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { ApiError, api } from '../../../../lib/api-client';
import { useApi } from '../../../../lib/use-api';
import { useCan } from '../admin-shell';
import { dateTime } from '../admin-ui';

interface SectorRow {
  slug: string;
  name: string;
  isActive: boolean;
  rule: SectorPaymentRule;
}

const RULE_LABEL: Record<SectorPaymentRule, string> = {
  inherit: 'Follow the main switch',
  required: 'Always pay before publishing',
  free: 'Always free',
};

/**
 * Whether each sector (shops, restaurants, stays, tours, jobs...) pays before
 * a listing goes live. Only applies once charging and payments are on.
 */
export function SectorRules() {
  const list = useApi<SectorRow[]>('/admin/billing/sectors');
  const can = useCan();
  const [draft, setDraft] = useState<Record<string, SectorPaymentRule>>({});
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const editable = can(P.BILLING_ACTIVATE);

  const save = async () => {
    try {
      await api('/admin/billing/sectors', { method: 'PATCH', body: { rules: draft } });
      setDraft({});
      setMessage({ tone: 'success', text: 'Sector payment rules saved.' });
      list.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    }
  };

  return (
    <Card
      title="Payments by sector"
      description="Choose, for each sector, whether posting there is paid: jobs, every Explore sector (shops, restaurants, stays, properties, tours...), Events (the hosting fee) and Earn (sponsored reels). “Follow the main switch” uses the matching “pay before” switch in Settings. Nothing is charged until charging and payments are on. Sector-only packages give credits that work in that sector only."
    >
      {list.error ? <Alert tone="danger">{list.error.message}</Alert> : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <ul className="mt-3 divide-y divide-border text-sm">
        {list.data?.map((s) => (
          <li key={s.slug} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span>
              <span className="font-medium">{s.name}</span>{' '}
              <span className="text-muted-foreground">{s.slug}</span>{' '}
              {s.isActive ? null : <Badge tone="neutral">Closed</Badge>}
            </span>
            <Select
              aria-label={`Payment rule for ${s.name}`}
              className="w-64"
              disabled={!editable}
              value={draft[s.slug] ?? s.rule}
              onChange={(e) =>
                setDraft((d) => ({ ...d, [s.slug]: e.target.value as SectorPaymentRule }))
              }
            >
              {Object.entries(RULE_LABEL).map(([v, label]) => (
                <option key={v} value={v}>
                  {label}
                </option>
              ))}
            </Select>
          </li>
        ))}
      </ul>
      <div className="mt-3 flex items-center gap-3">
        <Button disabled={!editable || !Object.keys(draft).length} onClick={() => void save()}>
          Save sector rules
        </Button>
        {editable ? null : (
          <span className="text-xs text-muted-foreground">
            Needs the billing activation permission.
          </span>
        )}
      </div>
    </Card>
  );
}

interface FxAdmin {
  enabled: boolean;
  markupPercent: number;
  currencies: string[];
  overrides: Record<string, number>;
  rates: FxTable | null;
}

/** Exchange rates used for local prices, with manual overrides. */
export function Currencies() {
  const fx = useApi<FxAdmin>('/admin/billing/fx');
  const can = useCan();
  const [code, setCode] = useState('');
  const [rate, setRate] = useState('');
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);
  const editable = can(P.BILLING_MANAGE);

  const call = async (path: string, init: Parameters<typeof api>[1], text: string) => {
    try {
      await api(path, init);
      setMessage({ tone: 'success', text });
      fx.reload();
    } catch (e) {
      setMessage({ tone: 'danger', text: e instanceof ApiError ? e.message : 'Could not save.' });
    }
  };
  const d = fx.data;

  return (
    <div className="space-y-4">
      {fx.error ? <Alert tone="danger">{fx.error.message}</Alert> : null}
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      <Card
        title="Local currency prices"
        description="Visitors see prices in their own currency (from their country or browser) and cards and PayPal charge in it. eSewa, Khalti and connectIPS always charge rupees. Turn this off, change the markup or the allowed currencies in Settings."
      >
        {d ? (
          <div className="space-y-2 text-sm">
            <p>
              <Badge tone={d.enabled ? 'success' : 'neutral'}>{d.enabled ? 'On' : 'Off'}</Badge>{' '}
              Markup {d.markupPercent}% · {d.currencies.length} currencies ·{' '}
              <Link href={'/admin/settings' as Route} className="text-primary hover:underline">
                Settings
              </Link>
            </p>
            <p className="text-muted-foreground">
              {d.rates
                ? `Rates from ${d.rates.source ?? 'a manual table'}, updated ${dateTime(d.rates.fetchedAt)}.`
                : 'No rates yet. Prices show in their own currency until rates arrive.'}
            </p>
            <Button
              size="sm"
              variant="outline"
              disabled={!editable}
              onClick={() =>
                void call('/admin/billing/fx/refresh', { method: 'POST' }, 'Rates updated.')
              }
            >
              Fetch rates now
            </Button>
          </div>
        ) : null}
      </Card>
      {d ? (
        <Card title="Rates per 1 US dollar" description="Your own rate wins over the fetched one.">
          <div className="grid gap-2 text-sm sm:grid-cols-3 lg:grid-cols-4">
            {d.currencies.map((c) => (
              <div
                key={c}
                className="flex justify-between rounded border border-border px-3 py-1.5"
              >
                <span className="font-medium">{c}</span>
                <span>
                  {c === 'USD'
                    ? 1
                    : (d.rates?.rates[c]?.toLocaleString(undefined, { maximumFractionDigits: 4 }) ??
                      '—')}
                  {d.overrides[c] ? (
                    <button
                      type="button"
                      className="ml-2 text-xs text-primary"
                      disabled={!editable}
                      onClick={() =>
                        void call(
                          '/admin/billing/fx',
                          { method: 'PATCH', body: { overrides: { [c]: null } } },
                          `${c} follows the fetched rate again.`,
                        )
                      }
                    >
                      own · reset
                    </button>
                  ) : null}
                </span>
              </div>
            ))}
          </div>
          <form
            className="mt-4 flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void call(
                '/admin/billing/fx',
                { method: 'PATCH', body: { overrides: { [code.toUpperCase()]: Number(rate) } } },
                `${code.toUpperCase()} rate set.`,
              ).then(() => {
                setCode('');
                setRate('');
              });
            }}
          >
            <Input
              aria-label="Currency"
              placeholder="NPR"
              maxLength={3}
              className="w-24"
              value={code}
              onChange={(e) => setCode(e.target.value)}
            />
            <Input
              aria-label="Units per US dollar"
              placeholder="133.50"
              type="number"
              step="any"
              min="0"
              className="w-36"
              value={rate}
              onChange={(e) => setRate(e.target.value)}
            />
            <Button
              size="sm"
              type="submit"
              disabled={!editable || !/^[A-Za-z]{3}$/.test(code) || !(Number(rate) > 0)}
            >
              Set my own rate
            </Button>
          </form>
        </Card>
      ) : null}
    </div>
  );
}
