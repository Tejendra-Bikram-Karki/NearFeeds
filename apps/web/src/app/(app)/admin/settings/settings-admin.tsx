'use client';

import {
  ANNOUNCEMENT_MAX,
  BILLING_SETTINGS,
  CHARGING_SWITCHES,
  JOB_IMPORT_KEY_PREFIX,
  MODULE_INFO,
  PLATFORM_MODULES,
  PLATFORM_PERMISSIONS as P,
  PLATFORM_SETTINGS as PS,
  moduleFlagKey,
} from '@nearfeeds/constants';
import { Alert, Badge, Button, Card, Field, Input, Textarea } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useState } from 'react';
import { Switch } from '../../../../components/switch';
import { ApiError, api, friendlyError } from '../../../../lib/api-client';
import { platformConfigChanged } from '../../../../lib/platform';
import type { Sector } from '../../../../lib/types';
import { useApi } from '../../../../lib/use-api';
import { useCan } from '../admin-shell';
import { dateTime } from '../admin-ui';

interface Setting {
  key: string;
  value: unknown;
  description: string | null;
  updatedAt: string;
}

interface Flag {
  key: string;
  enabled: boolean;
  description: string;
  updatedAt: string;
}

/** Plain names for the switches people use most. Others show their key. */
const NAMES: Record<string, string> = {
  [BILLING_SETTINGS.CHARGING_ENABLED]: 'Charging on (prices above zero apply)',
  [BILLING_SETTINGS.PAYMENT_COLLECTION_ENABLED]:
    'Take payments (eSewa, Khalti, connectIPS, card, PayPal, bank)',
  [BILLING_SETTINGS.PREMIUM_ENABLED]: 'Premium jobs and featured listings',
  [BILLING_SETTINGS.TAX_PERCENT]: 'Tax added at checkout (%)',
  [BILLING_SETTINGS.TAX_LABEL]: 'Tax name on receipts',
  [BILLING_SETTINGS.REQUIRE_JOB_POST]: 'Employers pay before a job goes live',
  [BILLING_SETTINGS.REQUIRE_LISTING_POST]: 'Businesses pay before a listing goes live',
  [BILLING_SETTINGS.REQUIRE_ORG_VERIFICATION]: 'Organizations pay for verification',
  [BILLING_SETTINGS.REQUIRE_EVENT_HOSTING]: 'Organizers pay the event hosting fee',
  [BILLING_SETTINGS.REQUIRE_SPONSORED_AD]: 'Organizations pay before running a sponsored ad',
  [BILLING_SETTINGS.FX_ENABLED]: 'Show and charge prices in each visitor’s currency',
  [BILLING_SETTINGS.FX_MARKUP_PERCENT]: 'Currency conversion markup (%)',
  [BILLING_SETTINGS.FX_REFRESH_HOURS]: 'Fetch exchange rates every … hours',
  [BILLING_SETTINGS.FX_CHARGE_CURRENCIES]: 'Currencies payers can be charged in',
  [BILLING_SETTINGS.FX_SOURCE_URLS]: 'Extra exchange rate sources',
  'listings.auto_pause_reports': 'Reports that pause a job or listing automatically',
  'import.overpass_urls': 'OpenStreetMap (Overpass) servers to try first, one per line',
  [PS.MAX_SEARCH_RADIUS_KM]: 'Longest custom search distance (km)',
  [PS.EARN_DAILY_POINTS_CAP]: 'Most points a member earns a day',
  [PS.EARN_AD_EVERY]: 'Sponsored reel after every … reels',
  [PS.EARN_AUTO_HIDE_REPORTS]: 'Reports that hide a reel automatically',
  [PS.WALK_AUTO_SUSPEND_REPORTS]: 'Reports that pause a walker automatically',
  [PS.WALK_INVITE_TTL_DAYS]: 'Days before a walk invite expires',
  [PS.ANNOUNCEMENT]: 'Announcement across the top of every page',
};

const GROUPS = [
  {
    title: 'Site and search',
    description:
      'The announcement shows to everyone until they close it. The search limit applies to the Custom distance in Find jobs, Explore and Find candidates.',
    match: (k: string) => k.startsWith('site.') || k.startsWith('discovery.'),
  },
  {
    title: 'Earn: reels and sponsored ads',
    description: 'Points have no cash value. Changes apply to the next reel a member watches.',
    match: (k: string) => k.startsWith('earn.'),
  },
  {
    title: 'Walk Together safety',
    description: null,
    match: (k: string) => k.startsWith('walk.'),
  },
  {
    title: 'Charging and payments',
    description:
      'Everything is free while these are off. Paid steps only apply when both “Charging on” and “Take payments” are on. When a “pay before” switch is off, posts go straight to approval as today.',
    match: (k: string) => k.startsWith('billing.') || k === BILLING_SETTINGS.PREMIUM_ENABLED,
  },
  {
    title: 'Moderation and imports',
    description: null,
    match: (k: string) => k.startsWith('listings.') || k.startsWith('import.'),
  },
  { title: 'Other settings', description: null, match: () => true },
];

/** System settings, charging switches (with a step-up check) and feature flags. */
export function SettingsAdmin() {
  const settings = useApi<Setting[]>('/admin/settings');
  const flags = useApi<Flag[]>('/admin/feature-flags');
  const can = useCan();
  const [message, setMessage] = useState<{ tone: 'success' | 'danger'; text: string } | null>(null);

  if (!can(P.SETTINGS_MANAGE)) {
    return <Alert tone="info">Your role cannot change platform settings.</Alert>;
  }

  const otherFlags = (flags.data ?? []).filter((f) => !f.key.startsWith('modules.'));
  const seen = new Set<string>();
  const grouped = GROUPS.map((g) => {
    const rows = (settings.data ?? []).filter(
      // sectors.active is a legacy copy: sectors open and close on the Sectors page.
      // Structured values (rates, sector rules) have their own pages in Billing.
      (s) =>
        s.key !== 'sectors.active' &&
        !s.key.startsWith(JOB_IMPORT_KEY_PREFIX) &&
        !(s.value && typeof s.value === 'object' && !Array.isArray(s.value)) &&
        !seen.has(s.key) &&
        g.match(s.key),
    );
    rows.forEach((s) => seen.add(s.key));
    return { ...g, rows };
  }).filter((g) => g.rows.length);

  return (
    <div className="space-y-6">
      {message ? <Alert tone={message.tone}>{message.text}</Alert> : null}
      {settings.error ? <Alert tone="danger">{settings.error.message}</Alert> : null}
      <ModulesCard
        flags={flags.data ?? []}
        onChanged={() => {
          flags.reload();
          platformConfigChanged();
        }}
        onError={(text) => setMessage({ tone: 'danger', text })}
      />
      {grouped.map((g) => (
        <Card key={g.title} title={g.title} description={g.description}>
          <ul className="divide-y divide-border">
            {g.rows.map((s) => (
              <SettingRow
                key={s.key}
                setting={s}
                canBilling={can(P.BILLING_ACTIVATE)}
                onSaved={(text) => {
                  setMessage({ tone: 'success', text });
                  settings.reload();
                  platformConfigChanged();
                }}
                onError={(text) => setMessage({ tone: 'danger', text })}
              />
            ))}
          </ul>
        </Card>
      ))}
      <Card
        title="Other feature flags"
        description="Developer switches for features that are still being set up."
      >
        <ul className="divide-y divide-border">
          {otherFlags.map((f) => (
            <li
              key={f.key}
              className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"
            >
              <div>
                <p className="font-medium">{f.key}</p>
                <p className="text-muted-foreground">{f.description}</p>
              </div>
              <Button
                size="sm"
                variant={f.enabled ? 'primary' : 'outline'}
                onClick={async () => {
                  try {
                    await api(`/admin/feature-flags/${f.key}`, {
                      method: 'PATCH',
                      body: { enabled: !f.enabled },
                    });
                    flags.reload();
                  } catch (e) {
                    setMessage({
                      tone: 'danger',
                      text: e instanceof ApiError ? e.message : 'Could not save.',
                    });
                  }
                }}
              >
                {f.enabled ? 'On' : 'Off'}
              </Button>
            </li>
          ))}
          {flags.data && otherFlags.length === 0 ? (
            <li className="py-3 text-sm text-muted-foreground">No flags yet.</li>
          ) : null}
        </ul>
      </Card>
    </div>
  );
}

function SettingRow({
  setting: s,
  canBilling,
  onSaved,
  onError,
}: {
  setting: Setting;
  canBilling: boolean;
  onSaved: (text: string) => void;
  onError: (text: string) => void;
}) {
  const name = NAMES[s.key] ?? s.key;
  const billing = s.key.startsWith('billing.') || s.key === BILLING_SETTINGS.PREMIUM_ENABLED;
  const locked = billing && !canBilling;
  const [draft, setDraft] = useState(
    Array.isArray(s.value) ? (s.value as string[]).join('\n') : String(s.value ?? ''),
  );
  const [confirming, setConfirming] = useState(false);
  const [code, setCode] = useState('');
  const [word, setWord] = useState('');
  const [pending, setPending] = useState(false);

  const save = async (value: unknown, extra: object = {}) => {
    setPending(true);
    try {
      await api(`/admin/settings/${encodeURIComponent(s.key)}`, {
        method: 'PATCH',
        body: { value, ...extra },
      });
      setConfirming(false);
      setCode('');
      setWord('');
      onSaved(`${name}: saved.`);
    } catch (e) {
      onError(e instanceof ApiError ? e.message : 'Could not save.');
    } finally {
      setPending(false);
    }
  };

  let control;
  if (typeof s.value === 'boolean') {
    const on = s.value;
    control = (
      <Button
        size="sm"
        variant={on ? 'primary' : 'outline'}
        disabled={locked || pending}
        onClick={() => {
          if (!on && CHARGING_SWITCHES.includes(s.key)) setConfirming(true);
          else void save(!on);
        }}
      >
        {on ? 'On' : 'Off'}
      </Button>
    );
  } else if (s.key === PS.ANNOUNCEMENT) {
    control = (
      <div className="w-full space-y-2 sm:w-96">
        <Textarea
          aria-label={name}
          rows={2}
          maxLength={ANNOUNCEMENT_MAX}
          placeholder="For example: Dashain holiday: job approvals may take a little longer."
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
        />
        <div className="flex items-center gap-2">
          <Button
            size="sm"
            variant="outline"
            disabled={pending}
            onClick={() => void save(draft.trim())}
          >
            {draft.trim() ? 'Show announcement' : 'Save'}
          </Button>
          {String(s.value ?? '') ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setDraft('');
                void save('');
              }}
            >
              Hide it
            </Button>
          ) : null}
          <span className="ml-auto text-xs text-muted-foreground">
            {draft.length}/{ANNOUNCEMENT_MAX}
          </span>
        </div>
      </div>
    );
  } else if (Array.isArray(s.value)) {
    control = (
      <div className="w-full space-y-2 sm:w-96">
        <Textarea
          aria-label={name}
          rows={3}
          value={draft}
          disabled={locked}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button
          size="sm"
          variant="outline"
          disabled={locked || pending}
          onClick={() =>
            void save(
              draft
                .split('\n')
                .map((x) => x.trim())
                .filter(Boolean),
            )
          }
        >
          Save
        </Button>
      </div>
    );
  } else {
    control = (
      <form
        className="flex gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void save(typeof s.value === 'number' ? Number(draft) : draft);
        }}
      >
        <Input
          aria-label={name}
          className="w-32"
          type={typeof s.value === 'number' ? 'number' : 'text'}
          step="any"
          value={draft}
          disabled={locked}
          onChange={(e) => setDraft(e.target.value)}
        />
        <Button size="sm" variant="outline" type="submit" disabled={locked || pending}>
          Save
        </Button>
      </form>
    );
  }

  return (
    <li className="py-3 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="font-medium">
            {name}{' '}
            {CHARGING_SWITCHES.includes(s.key) ? <Badge tone="warning">Charges money</Badge> : null}
          </p>
          {s.description ? <p className="text-muted-foreground">{s.description}</p> : null}
          <p className="text-xs text-muted-foreground">
            {s.key} · changed {dateTime(s.updatedAt)}
            {locked ? ' · needs the billing activation permission' : ''}
          </p>
        </div>
        {control}
      </div>
      {confirming ? (
        <div className="mt-3 space-y-3 rounded-lg bg-warning-soft p-4">
          <p className="font-medium">
            Turning this on can charge customers real money. Confirm with your authenticator code.
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`code-${s.key}`} label="Authenticator code">
              <Input
                id={`code-${s.key}`}
                inputMode="numeric"
                autoComplete="one-time-code"
                value={code}
                onChange={(e) => setCode(e.target.value)}
              />
            </Field>
            <Field id={`word-${s.key}`} label="Type CHARGE to confirm">
              <Input id={`word-${s.key}`} value={word} onChange={(e) => setWord(e.target.value)} />
            </Field>
          </div>
          <div className="flex gap-2">
            <Button
              disabled={pending || !code || word.toUpperCase() !== 'CHARGE'}
              onClick={() => void save(true, { mfaCode: code, confirm: word })}
            >
              Turn on
            </Button>
            <Button variant="ghost" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </div>
      ) : null}
    </li>
  );
}

/** Sectors that are whole features rather than places to explore. */
const FEATURE_SECTORS: { slug: string; label: string; description: string }[] = [
  {
    slug: 'walk',
    label: 'Walk Together',
    description: 'Adults find people nearby to walk with, with invites, blocks and reports.',
  },
  {
    slug: 'earn',
    label: 'Earn: reels and sponsored ads',
    description: 'Short videos, sponsored reels organizations run, and points for watching.',
  },
];

/** One place to switch whole parts of NearFeeds on or off. */
function ModulesCard({
  flags,
  onChanged,
  onError,
}: {
  flags: Flag[];
  onChanged: () => void;
  onError: (text: string) => void;
}) {
  const sectors = useApi<Sector[]>('/admin/sectors');
  const [busy, setBusy] = useState<string | null>(null);

  const run = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key);
    try {
      await fn();
      onChanged();
    } catch (e) {
      onError(friendlyError(e, 'Could not save.'));
    } finally {
      setBusy(null);
    }
  };

  const rows: {
    key: string;
    label: string;
    description: string;
    on: boolean;
    toggle: () => Promise<unknown>;
  }[] = [
    ...PLATFORM_MODULES.map((m) => {
      const on = flags.find((f) => f.key === moduleFlagKey(m))?.enabled ?? true;
      return {
        key: m,
        label: MODULE_INFO[m].label,
        description: MODULE_INFO[m].description,
        on,
        toggle: () =>
          api(`/admin/feature-flags/${moduleFlagKey(m)}`, {
            method: 'PATCH',
            body: { enabled: !on },
          }),
      };
    }),
    ...FEATURE_SECTORS.flatMap((f) => {
      const sector = sectors.data?.find((x) => x.slug === f.slug);
      if (!sector) return [];
      return [
        {
          key: f.slug,
          label: f.label,
          description: f.description,
          on: sector.isActive,
          toggle: async () => {
            await api(`/admin/sectors/${f.slug}`, {
              method: 'PATCH',
              body: { isActive: !sector.isActive },
            });
            sectors.reload();
          },
        },
      ];
    }),
  ];

  return (
    <Card
      title="Parts of NearFeeds"
      description="Switch whole features on or off for everyone. Nothing is deleted: switching back on brings everything back. Admin tools stay available so you can still moderate."
    >
      <ul className="divide-y divide-border">
        {rows.map((r) => (
          <li key={r.key} className="flex items-center justify-between gap-4 py-3 text-sm">
            <div className="min-w-0">
              <p className="font-medium">{r.label}</p>
              <p className="text-muted-foreground">{r.description}</p>
            </div>
            <Switch
              checked={r.on}
              disabled={busy === r.key}
              aria-label={r.label}
              onChange={() => void run(r.key, r.toggle)}
            />
          </li>
        ))}
        <li className="flex items-center justify-between gap-4 py-3 text-sm">
          <div className="min-w-0">
            <p className="font-medium">Explore nearby places</p>
            <p className="text-muted-foreground">
              Restaurants, stays, shops, offers, tours and more open one sector at a time.
            </p>
          </div>
          <Link
            href={'/admin/sectors' as Route}
            className="shrink-0 text-sm font-medium text-primary hover:underline"
          >
            Open sectors
          </Link>
        </li>
      </ul>
    </Card>
  );
}
