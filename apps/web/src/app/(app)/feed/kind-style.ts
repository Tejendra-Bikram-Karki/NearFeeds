import type { FeedPost } from '@/lib/types';

/** One colour and icon per post kind, used on badges and filter chips. */
export const KIND_STYLE: Record<FeedPost['kind'], { icon: string; badge: string }> = {
  update: { icon: '📣', badge: 'bg-muted text-foreground' },
  hiring: { icon: '💼', badge: 'bg-primary-soft text-primary' },
  seeking: { icon: '🙋', badge: 'bg-success-soft text-success' },
  question: { icon: '❓', badge: 'bg-warning-soft text-warning' },
};
