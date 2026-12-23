'use client';

import { buttonVariants, cn } from '@nearfeeds/ui';
import Link from 'next/link';
import { useId, useState } from 'react';

const TABS = {
  seekers: {
    label: 'For job seekers',
    title: 'Find a job close to home',
    steps: [
      ['Pick a place', 'A town, a point on the map or your location, and how far you can travel.'],
      [
        'Compare jobs',
        'Jobs are sorted by your skills, experience, pay and distance, and we show why.',
      ],
      ['Apply', 'Answer the employer’s questions and send your profile.'],
      [
        'Follow your application',
        'We tell you when its status changes and when an interview is set.',
      ],
    ],
    cta: { href: '/register', label: 'Create your profile' },
  },
  employers: {
    label: 'For employers',
    title: 'Hire people who live nearby',
    steps: [
      ['Post for each branch', 'People who live near that branch see the job first.'],
      ['Ask what matters', 'Set must-have questions and see who meets them.'],
      ['Work as a team', 'Shortlist, schedule interviews and leave notes for each other.'],
      ['Find candidates', 'Search people who are open to work around any location.'],
    ],
    cta: { href: '/employer', label: 'Post a job' },
  },
} as const;

type Key = keyof typeof TABS;

/** Seekers and employers side by side, switchable with tabs (arrow keys work). */
export function AudienceTabs({ signedIn = false }: { signedIn?: boolean }) {
  const [tab, setTab] = useState<Key>('seekers');
  const id = useId();
  const t = TABS[tab];
  const keys = Object.keys(TABS) as Key[];

  return (
    <div>
      <div
        role="tablist"
        aria-label="Who NearFeeds is for"
        className="inline-flex rounded-full border border-border bg-surface p-1"
        onKeyDown={(e) => {
          if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
          const next =
            keys[
              (keys.indexOf(tab) + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length
            ]!;
          setTab(next);
          document.getElementById(`${id}-${next}`)?.focus();
        }}
      >
        {keys.map((k) => (
          <button
            key={k}
            id={`${id}-${k}`}
            type="button"
            role="tab"
            aria-selected={tab === k}
            aria-controls={`${id}-panel`}
            tabIndex={tab === k ? 0 : -1}
            onClick={() => setTab(k)}
            className={cn(
              'rounded-full px-4 py-2 text-sm font-medium transition-colors',
              tab === k
                ? 'bg-primary text-primary-foreground shadow'
                : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {TABS[k].label}
          </button>
        ))}
      </div>

      <div
        id={`${id}-panel`}
        role="tabpanel"
        aria-labelledby={`${id}-${tab}`}
        key={tab}
        className="mt-6"
      >
        <h3 className="text-xl font-semibold tracking-tight">{t.title}</h3>
        <ol className="mt-5 grid gap-6 sm:grid-cols-2 lg:grid-cols-4">
          {t.steps.map(([title, body], i) => (
            <li key={title}>
              <p className="font-semibold">
                <span className="text-primary">{i + 1}.</span> {title}
              </p>
              <p className="mt-1 text-sm leading-6 text-muted-foreground">{body}</p>
            </li>
          ))}
        </ol>
        <Link
          href={signedIn && tab === 'seekers' ? '/profile' : t.cta.href}
          className={cn(buttonVariants({ size: 'lg' }), 'mt-6')}
        >
          {signedIn && tab === 'seekers' ? 'Update your profile' : t.cta.label}
        </Link>
      </div>
    </div>
  );
}
