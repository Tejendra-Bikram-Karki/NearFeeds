'use client';

import { buttonVariants, cn } from '@nearfeeds/ui';
import Link from 'next/link';
import { useId, useState } from 'react';

const TABS = {
  seekers: {
    label: 'For job seekers',
    title: 'Your next job is closer than you think',
    steps: [
      ['📍', 'Pick a place', 'A town, the map or your location, and how far you can travel.'],
      [
        '🎯',
        'See your best matches',
        'Ranked by skills, experience, pay and distance, with reasons.',
      ],
      ['⚡', 'Apply in one tap', 'Answer a few quick questions and send your profile.'],
      [
        '📈',
        'Track every step',
        'From screening to interview to offer, with updates as they happen.',
      ],
    ],
    cta: { href: '/register', label: 'Create your free profile' },
    preview: [
      ['Cashier', 'Bhatbhateni · 1.2 km', '92% match'],
      ['Accountant', 'Valley Traders · 3.4 km', '88% match'],
      ['Delivery rider', 'QuickMart · 0.8 km', '81% match'],
    ],
  },
  employers: {
    label: 'For employers',
    title: 'Hire people who live nearby, fast',
    steps: [
      ['🏢', 'Post for each branch', 'Jobs show to people near that branch first.'],
      ['✅', 'Screen in seconds', 'Must-have questions and an optional AI second opinion.'],
      ['🗂️', 'Run one pipeline', 'Shortlist, schedule interviews and hand off with notes.'],
      ['🔎', 'Find candidates', 'Search open-to-work profiles around any location.'],
    ],
    cta: { href: '/employer', label: 'Start hiring free' },
    preview: [
      ['Anjali S.', 'Meets must-haves', 'Interview set'],
      ['Bikash T.', 'AI 84/100', 'Shortlisted'],
      ['Pooja K.', '2.1 km away', 'Hired'],
    ],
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
        className="animate-nf-fade-up mt-8 grid gap-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center"
      >
        <div>
          <h3 className="text-2xl font-bold tracking-tight sm:text-3xl">{t.title}</h3>
          <ol className="mt-6 grid gap-3 sm:grid-cols-2">
            {t.steps.map(([icon, title, body], i) => (
              <li key={title} className="rounded-2xl border border-border bg-surface p-5">
                <div className="flex items-center justify-between">
                  <span
                    aria-hidden
                    className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-lg"
                  >
                    {icon}
                  </span>
                  <span className="text-xs font-semibold text-muted-foreground">0{i + 1}</span>
                </div>
                <p className="mt-3 font-semibold">{title}</p>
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
        <div
          aria-hidden
          className="rounded-3xl bg-gradient-to-br from-primary to-primary-hover p-6 shadow-xl shadow-primary/20"
        >
          <div className="space-y-3">
            {t.preview.map(([a, b, c], i) => (
              <div
                key={a}
                style={{ animationDelay: `${i * 0.6}s` }}
                className="animate-nf-float flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-lg"
              >
                <span className="flex size-10 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary">
                  {a.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">{a}</span>
                  <span className="block truncate text-xs text-muted-foreground">{b}</span>
                </span>
                <span className="rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                  {c}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
