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
    key: 'billing.tax_percent',
    value: 0,
    description: 'Tax added to every price, in percent (for example 13 for VAT in Nepal).',
  },
  {
    key: 'billing.tax_label',
    value: 'VAT',
    description: 'What the tax is called on checkout and invoices.',
  },
  {
    key: 'billing.require_payment.job_post',
    value: false,
    description: 'Employers pay before a job goes to review or live. Off in Phase 1.',
  },
  {
    key: 'billing.require_payment.listing_post',
    value: false,
    description: 'Businesses pay before a listing goes to review or live. Off in Phase 1.',
  },
  {
    key: 'billing.require_payment.org_verification',
    value: false,
    description: 'Organizations pay before asking for the Business Verified badge. Off in Phase 1.',
  },
  {
    key: 'billing.require_payment.sponsored_ad',
    value: false,
    description: 'Organizations pay before a sponsored reel goes to review. Off in Phase 1.',
  },
  {
    key: 'listings.auto_pause_reports',
    value: 3,
    description: 'Open reports from different people that pause a job or listing until reviewed.',
  },
  {
    key: 'import.overpass_urls',
    value: [],
    description:
      'Extra OpenStreetMap Overpass servers for Import places, tried first (for example a keyed provider).',
  },
  {
    key: 'sectors.active',
    value: ['jobs'],
    description: 'Sector slugs open to publishing and discovery.',
  },
];
