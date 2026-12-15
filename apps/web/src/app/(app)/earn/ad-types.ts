import type { AdStatus } from '@nearfeeds/constants';

export interface Ad {
  id: string;
  status: AdStatus;
  rewardPoints: number;
  maxViews: number;
  paidViews: number;
  budgetPoints: number;
  linkUrl: string | null;
  linkLabel: string | null;
  reviewNote: string | null;
  createdAt: string;
  reel: { id: string; caption: string | null; status: string; views: number; videoUrl: string };
  organization: { id: string; name: string; slug: string } | null;
}
