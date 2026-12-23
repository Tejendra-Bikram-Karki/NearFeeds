'use client';

import { Icon } from '@/components/icon';
import { useState } from 'react';
import { usePlatformConfig } from '../lib/platform';

const DISMISSED_KEY = 'nf:announcement-dismissed';

/** The admin's site-wide announcement, until the visitor closes it. */
export function AnnouncementBanner() {
  const { announcement } = usePlatformConfig();
  const [dismissed, setDismissed] = useState<string | null>(() =>
    typeof window === 'undefined' ? null : window.localStorage.getItem(DISMISSED_KEY),
  );
  if (!announcement || dismissed === announcement) return null;
  return (
    <div
      role="region"
      aria-label="Announcement"
      className="flex items-center justify-center gap-3 bg-primary px-4 py-2 text-center text-sm text-primary-foreground"
    >
      <Icon name="megaphone" />
      <p className="min-w-0">{announcement}</p>
      <button
        type="button"
        aria-label="Close announcement"
        className="rounded-full px-2 text-base leading-none opacity-80 hover:opacity-100"
        onClick={() => {
          window.localStorage.setItem(DISMISSED_KEY, announcement);
          setDismissed(announcement);
        }}
      >
        ×
      </button>
    </div>
  );
}
