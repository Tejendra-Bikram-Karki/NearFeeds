import { APP_TAGLINE } from '@nearfeeds/constants';
import { OG_SIZE, ogCard } from './og-card';

export const alt = 'NearFeeds: find jobs near you and hire people around you';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default function Image() {
  return ogCard({
    eyebrow: 'Location-first jobs',
    title: APP_TAGLINE,
    lines: ['Find work near you. Hire people around you.'],
  });
}
