/**
 * Parts of NearFeeds that admins switch on or off without a release. Each one is
 * a feature flag (ops.feature_flags) named `modules.<key>`; a missing flag counts
 * as on, so a fresh database works before it is seeded. Walk Together, Earn and
 * the Explore sectors open and close as sectors instead.
 */
export const PLATFORM_MODULES = ['feed', 'messages'] as const;
export type PlatformModule = (typeof PLATFORM_MODULES)[number];

export const moduleFlagKey = (m: PlatformModule) => `modules.${m}`;

export const MODULE_INFO: Record<PlatformModule, { label: string; description: string }> = {
  feed: {
    label: 'Feed',
    description: 'Posts, comments, reposts and mentions from people and organizations nearby.',
  },
  messages: {
    label: 'Messages',
    description: 'Direct messages and message requests between members.',
  },
};

/** Numbers and text admins tune from Settings. Services fall back to the defaults. */
export const PLATFORM_SETTINGS = {
  MAX_SEARCH_RADIUS_KM: 'discovery.max_radius_km',
  EARN_DAILY_POINTS_CAP: 'earn.daily_points_cap',
  EARN_AD_EVERY: 'earn.ad_every',
  EARN_AUTO_HIDE_REPORTS: 'earn.auto_hide_reports',
  WALK_AUTO_SUSPEND_REPORTS: 'walk.auto_suspend_reports',
  WALK_INVITE_TTL_DAYS: 'walk.invite_ttl_days',
  ANNOUNCEMENT: 'site.announcement',
} as const;

/** Allowed ranges for the number settings above. */
export const PLATFORM_SETTING_RANGES: Record<string, [number, number]> = {
  [PLATFORM_SETTINGS.MAX_SEARCH_RADIUS_KM]: [100, 1000],
  [PLATFORM_SETTINGS.EARN_DAILY_POINTS_CAP]: [0, 10_000],
  [PLATFORM_SETTINGS.EARN_AD_EVERY]: [2, 20],
  [PLATFORM_SETTINGS.EARN_AUTO_HIDE_REPORTS]: [1, 100],
  [PLATFORM_SETTINGS.WALK_AUTO_SUSPEND_REPORTS]: [1, 100],
  [PLATFORM_SETTINGS.WALK_INVITE_TTL_DAYS]: [1, 90],
};

/** Longest announcement shown across the top of every page. */
export const ANNOUNCEMENT_MAX = 280;

/** What every visitor's browser needs to know about the platform. */
export interface PublicPlatformConfig {
  modules: Record<PlatformModule, boolean>;
  maxSearchRadiusKm: number;
  announcement: string | null;
  /** Charging and payment collection are both on: prices and checkout are shown. */
  payments: boolean;
}
