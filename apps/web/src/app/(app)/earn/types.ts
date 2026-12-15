export interface ReelCounts {
  likes: number;
  comments: number;
  reposts: number;
  shares: number;
  views: number;
}

export interface Reel {
  id: string;
  caption: string | null;
  status: 'published' | 'hidden' | 'removed';
  createdAt: string;
  videoUrl: string;
  author: { id: string; name: string; avatarId: string | null };
  organization: { id: string; name: string; slug: string } | null;
  counts: ReelCounts;
  liked: boolean;
  reposted: boolean;
  mine: boolean;
  sponsored: {
    rewardPoints: number;
    linkUrl: string | null;
    linkLabel: string | null;
    rewarded: boolean;
    canEarn: boolean;
    minWatchMs: number;
  } | null;
}

export interface ReelComment {
  id: string;
  body: string;
  createdAt: string;
  author: { id: string; name: string; avatarId: string | null };
  canDelete: boolean;
}

export interface ViewResult {
  awarded: number;
  reason: string;
  remainingMs?: number;
  balance: number;
}

export interface Points {
  balance: number;
  today: number;
  dailyCap: number;
  entries: {
    id: string;
    delta: number;
    reason: 'ad_view' | 'admin_adjust';
    note: string | null;
    createdAt: string;
    sponsor: string | null;
  }[];
}

/** Sent on window when points change, so the header pill can refresh. */
export const POINTS_CHANGED = 'nearfeeds:points-changed';
