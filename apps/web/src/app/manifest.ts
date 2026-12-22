import { APP_NAME, APP_TAGLINE } from '@nearfeeds/constants';
import type { MetadataRoute } from 'next';
import { ICON_VERSION } from '@/lib/brand-icon';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: '/',
    name: `${APP_NAME} - ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description: 'Find jobs, places and people near you, anywhere in the world.',
    start_url: '/dashboard?source=pwa',
    scope: '/',
    display: 'standalone',
    display_override: ['window-controls-overlay', 'standalone'],
    orientation: 'portrait',
    background_color: '#f6f6f8',
    theme_color: '#6629fa',
    categories: ['business', 'social', 'lifestyle', 'travel'],
    icons: [
      { src: `/icon.svg?v=${ICON_VERSION}`, sizes: 'any', type: 'image/svg+xml' },
      {
        src: `/pwa-icon/192?v=${ICON_VERSION}`,
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/pwa-icon/512?v=${ICON_VERSION}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: `/pwa-icon/maskable?v=${ICON_VERSION}`,
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      },
    ],
    shortcuts: [
      { name: 'Find jobs near me', short_name: 'Jobs', url: '/jobs' },
      { name: 'Explore nearby', short_name: 'Explore', url: '/explore' },
      { name: 'Nearby feed', short_name: 'Feed', url: '/feed' },
      { name: 'Messages', short_name: 'Messages', url: '/messages' },
    ],
  };
}
