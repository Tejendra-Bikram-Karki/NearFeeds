import { APP_NAME, APP_TAGLINE } from '@nearfeeds/constants';
import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: `${APP_NAME} - ${APP_TAGLINE}`,
    short_name: APP_NAME,
    description: 'Find jobs, places and people near you, anywhere in the world.',
    start_url: '/',
    display: 'standalone',
    background_color: '#f6f6f8',
    theme_color: '#6629fa',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml' }],
  };
}
