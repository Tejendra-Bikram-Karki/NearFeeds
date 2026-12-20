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
    key: 'billing.require_payment.event_hosting',
    value: true,
    description:
      'Organizers pay the event hosting fee (Rs 300 to start) before an event goes to review or live. Only charged once charging and payment collection are on.',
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
  {
    key: 'discovery.max_radius_km',
    value: 500,
    description: 'Longest custom distance people can search for jobs, places and candidates (km).',
  },
  {
    key: 'earn.daily_points_cap',
    value: 200,
    description: 'Most points one member can collect from sponsored reels in a day.',
  },
  {
    key: 'earn.ad_every',
    value: 4,
    description: 'Show one sponsored reel after this many regular reels.',
  },
  {
    key: 'earn.auto_hide_reports',
    value: 3,
    description: 'Open reports that hide a reel until a moderator looks.',
  },
  {
    key: 'walk.auto_suspend_reports',
    value: 3,
    description: 'Reports from different people that suspend a walker until an admin looks.',
  },
  {
    key: 'walk.invite_ttl_days',
    value: 14,
    description: 'Days before an unanswered walk invite expires.',
  },
  {
    key: 'site.announcement',
    value: '',
    description: 'A short message shown across the top of every page. Leave empty to hide it.',
  },
];
