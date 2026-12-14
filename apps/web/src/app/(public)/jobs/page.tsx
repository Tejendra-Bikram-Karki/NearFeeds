import type { Metadata } from 'next';
import { SiteHeader } from '../../../components/site-header';
import { JobSearch } from './job-search';

export const metadata: Metadata = {
  title: 'Find jobs near you',
  description: 'Search jobs within a few kilometres of any place in Nepal.',
};

export default function JobsPage() {
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <JobSearch />
      </main>
    </div>
  );
}
