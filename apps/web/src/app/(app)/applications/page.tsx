import { cn } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { ApplicationsList } from './applications-list';
import { SavedJobsList } from './saved-jobs-list';

export const metadata: Metadata = { title: 'My jobs' };

const TABS = [
  { key: 'applied', label: 'Applied', href: '/applications' },
  { key: 'saved', label: 'Saved', href: '/applications?tab=saved' },
] as const;

export default async function ApplicationsPage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string }>;
}) {
  const tab = (await searchParams).tab === 'saved' ? 'saved' : 'applied';
  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">My jobs</h1>
        <nav aria-label="My jobs" className="mt-3 flex gap-1 border-b border-border">
          {TABS.map((t) => (
            <Link
              key={t.key}
              href={t.href as Route}
              aria-current={tab === t.key ? 'page' : undefined}
              className={cn(
                '-mb-px border-b-2 px-4 py-2 text-sm font-medium',
                tab === t.key
                  ? 'border-primary text-primary'
                  : 'border-transparent text-muted-foreground hover:text-foreground',
              )}
            >
              {t.label}
            </Link>
          ))}
        </nav>
      </div>
      {tab === 'saved' ? <SavedJobsList /> : <ApplicationsList />}
    </div>
  );
}
