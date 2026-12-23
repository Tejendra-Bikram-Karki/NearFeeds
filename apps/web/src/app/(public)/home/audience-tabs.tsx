'use client';

import { buttonVariants, cn } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import { useId, useState } from 'react';
import type { JobCard } from '@/lib/types';
import { ago, money } from './live-board';

const TABS = {
  seekers: {
    label: 'For job seekers',
    title: 'Find a job near home',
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
    stages: [
      ['📨', 'Applied', 'The employer has your profile'],
      ['📅', 'Interview', 'Date, time and place in one spot'],
      ['🤝', 'Offer', 'You hear back in the app'],
    ],
  },
  employers: {
    label: 'For employers',
    title: 'Hire people who live nearby',
    steps: [
      ['🏢', 'Post for each branch', 'Jobs show to people near that branch first.'],
      ['✅', 'Ask your must-haves', 'Short questions up front show who fits the job.'],
      ['🗂️', 'Run one pipeline', 'Shortlist, schedule interviews and hand off with notes.'],
      ['🔎', 'Find candidates', 'Search open-to-work profiles around any location.'],
    ],
    cta: { href: '/employer', label: 'Start hiring free' },
    stages: [
      ['📋', 'Shortlist', 'Compare answers, skills and distance'],
      ['📅', 'Interview', 'Set a time and share feedback'],
      ['🤝', 'Hire', 'Send the offer and close the job'],
    ],
  },
} as const;

type Key = keyof typeof TABS;

/** Seekers and employers side by side, switchable with tabs (arrow keys work). */
export function AudienceTabs({
  signedIn = false,
  jobs = [],
}: {
  signedIn?: boolean;
  jobs?: JobCard[];
}) {
  const [tab, setTab] = useState<Key>('seekers');
  const id = useId();
  const t = TABS[tab];
  const keys = Object.keys(TABS) as Key[];
  // Real openings for seekers; without any, the steps after applying.
  const showJobs = tab === 'seekers' && jobs.length > 0;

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
              <li key={title} className="nf-card nf-card-hover group p-5">
                <div className="flex items-center justify-between">
                  <span
                    aria-hidden
                    className="flex size-10 items-center justify-center rounded-xl bg-primary-soft text-lg transition group-hover:scale-110 group-hover:rotate-6"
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
        <div className="rounded-3xl bg-gradient-to-br from-primary to-primary-hover p-6 shadow-xl shadow-primary/20">
          {showJobs ? (
            <>
              <p className="mb-3 text-sm font-medium text-white/80">Newest jobs</p>
              <ul className="space-y-3">
                {jobs.slice(0, 3).map((j, i) => (
                  <li
                    key={j.id}
                    style={{ animationDelay: `${i * 0.6}s` }}
                    className="animate-nf-float"
                  >
                    <Link
                      href={`/jobs/${j.id}` as Route}
                      className="flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-lg transition hover:scale-[1.03]"
                    >
                      <PanelRow
                        mark={j.title.slice(0, 1)}
                        title={j.title}
                        text={[j.organization.name, j.area].filter(Boolean).join(' · ')}
                      />
                      <span className="shrink-0 rounded-full bg-success-soft px-2 py-0.5 text-xs font-medium text-success">
                        {money(j) ?? ago(j.publishedAt)}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <>
              <p className="mb-3 text-sm font-medium text-white/80">
                {tab === 'seekers' ? 'After you apply' : 'After people apply'}
              </p>
              <ol className="space-y-3">
                {t.stages.map(([icon, title, text], i) => (
                  <li
                    key={title}
                    style={{ animationDelay: `${i * 0.6}s` }}
                    className="animate-nf-float flex items-center gap-3 rounded-2xl bg-surface p-4 shadow-lg"
                  >
                    <PanelRow mark={icon} title={title} text={text} />
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function PanelRow({ mark, title, text }: { mark: string; title: string; text: string }) {
  return (
    <>
      <span
        aria-hidden
        className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
      >
        {mark}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-semibold">{title}</span>
        <span className="block truncate text-xs text-muted-foreground">{text}</span>
      </span>
    </>
  );
}
