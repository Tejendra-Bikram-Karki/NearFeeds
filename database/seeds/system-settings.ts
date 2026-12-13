/**
 * Phase 1 defaults (SRS 23 and 56). NearFeeds is fully free: every charging
 * and enforcement switch is off. Seeding never overwrites a value an admin
 * has already changed.
 */
export const PHASE_1_SYSTEM_SETTINGS: ReadonlyArray<{
  key: string;
  value: unknown;
  description: string;
}> = [
  {
    key: 'billing.charging_enabled',
    value: false,
    description: 'Master switch for calculating non-zero fees. Off in Phase 1.',
  },
  {
    key: 'billing.payment_collection_enabled',
    value: false,
    description: 'Allows payment gateways to create payments. Off in Phase 1.',
  },
  {
    key: 'subscriptions.enforcement_enabled',
    value: false,
    description: 'Enforces plan entitlements. Off in Phase 1 (checks log only).',
  },
  {
    key: 'billing.default_service_charge_percent',
    value: 0,
    description: 'Default service charge in percent.',
  },
  {
    key: 'listings.premium_enabled',
    value: false,
    description: 'Featured or boosted listings in ranking. Off in Phase 1.',
  },
  {
    key: 'sectors.active',
    value: ['jobs'],
    description: 'Sector slugs open to publishing and discovery.',
  },
];
