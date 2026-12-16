'use client';

import {
  DEFAULT_MAX_SEARCH_RADIUS_KM,
  type PlatformModule,
  type PublicPlatformConfig,
} from '@nearfeeds/constants';
import { useEffect, useState } from 'react';
import { api } from './api-client';

/** Used until the API answers, and if it cannot: everything on, nothing announced. */
export const DEFAULT_PLATFORM_CONFIG: PublicPlatformConfig = {
  modules: { feed: true, messages: true },
  maxSearchRadiusKm: DEFAULT_MAX_SEARCH_RADIUS_KM,
  announcement: null,
};

/** Fired after an admin changes a switch, so open pages pick it up at once. */
export const PLATFORM_CONFIG_CHANGED = 'nearfeeds:platform-config-changed';

let pending: Promise<PublicPlatformConfig> | null = null;
let cached: { at: number; value: PublicPlatformConfig } | null = null;
const TTL_MS = 30_000;

function load(): Promise<PublicPlatformConfig> {
  if (cached && Date.now() - cached.at < TTL_MS) return Promise.resolve(cached.value);
  pending ??= api<{ data: PublicPlatformConfig }>('/platform/config')
    .then((r) => {
      cached = { at: Date.now(), value: r.data };
      return r.data;
    })
    .catch(() => cached?.value ?? DEFAULT_PLATFORM_CONFIG)
    .finally(() => {
      pending = null;
    });
  return pending;
}

/** Tells every open component that the platform config changed. */
export function platformConfigChanged(): void {
  cached = null;
  window.dispatchEvent(new Event(PLATFORM_CONFIG_CHANGED));
}

/** Which parts of NearFeeds are on, the search distance limit and any announcement. */
export function usePlatformConfig(): PublicPlatformConfig & { loaded: boolean } {
  const [state, setState] = useState<{ value: PublicPlatformConfig; loaded: boolean }>(() => ({
    value: cached?.value ?? DEFAULT_PLATFORM_CONFIG,
    loaded: Boolean(cached),
  }));
  useEffect(() => {
    let live = true;
    const refresh = () =>
      void load().then((value) => {
        if (live) setState({ value, loaded: true });
      });
    refresh();
    window.addEventListener(PLATFORM_CONFIG_CHANGED, refresh);
    return () => {
      live = false;
      window.removeEventListener(PLATFORM_CONFIG_CHANGED, refresh);
    };
  }, []);
  return { ...state.value, loaded: state.loaded };
}

/** Whether a switchable part of NearFeeds is on (true until the API says otherwise). */
export function useModuleEnabled(module: PlatformModule): boolean {
  return usePlatformConfig().modules[module] !== false;
}
