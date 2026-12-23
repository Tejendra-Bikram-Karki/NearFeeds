import type { IconName } from '@/components/icon';
import type { FeedPost } from '@/lib/types';

/** One colour and icon per post kind, used on badges and filter chips. */
export const KIND_STYLE: Record<FeedPost['kind'], { icon: IconName; badge: string }> = {
  update: { icon: 'megaphone', badge: 'bg-muted text-foreground' },
  hiring: { icon: 'briefcase', badge: 'bg-primary-soft text-primary' },
  seeking: { icon: 'hand', badge: 'bg-success-soft text-success' },
  question: { icon: 'circle-help', badge: 'bg-warning-soft text-warning' },
};
