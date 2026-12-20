import { missingOrOffline } from '@/components/missing-or-offline';
import { HeroStat, PageHero } from '@/components/page-hero';
import { SiteFooter } from '@/components/site-footer';
import { SiteHeader } from '@/components/site-header';
import type { EventPage } from '@/lib/events';
import { serverGet } from '@/lib/server-api';
import { buttonVariants } from '@nearfeeds/ui';
import type { Metadata, Route } from 'next';
import Link from 'next/link';
import { EventSearch } from './event-search';

export const revalidate = 60;

export const metadata: Metadata = {
  title: 'Events near you',
  description:
    'Hackathons, meetups, matches, gigs, classes and festivals near you on NearFeeds. Join one, or host your own.',
  alternates: { canonical: '/events' },
};

export default async function EventsPage() {
  const first = await serverGet<EventPage>('/events?page=1');
  if (!first) return missingOrOffline();
  return (
    <div className="flex min-h-dvh flex-col">
      <SiteHeader space="explore" />
      <main className="mx-auto w-full max-w-6xl flex-1 space-y-8 px-4 py-8 sm:px-6">
        <PageHero
          eyebrow="Explore · Events"
          title={
            <>
              Things to do <span className="nf-gradient-text">near you</span>
            </>
          }
          description="Hackathons, meetups, matches, gigs, classes and festivals around you. Say you are joining in one tap, or host your own event."
          aside={
            <div className="grid grid-cols-2 gap-3 sm:w-72">
              <HeroStat icon="📅" label="Upcoming" value={first.total.toLocaleString('en-IN')} />
              <HeroStat icon="📍" label="Search from" value="5 km" />
            </div>
          }
        >
          <div className="flex flex-wrap gap-2">
            <Link
              href={'/my-events/new' as Route}
              className={buttonVariants({ variant: 'accent', size: 'lg' })}
            >
              Host an event
            </Link>
            <Link
              href={'/my-events' as Route}
              className="inline-flex h-12 items-center rounded-lg border border-white/30 px-5 text-sm font-medium text-white hover:bg-white/10"
            >
              My events
            </Link>
          </div>
        </PageHero>
        <EventSearch initial={first} />
      </main>
      <SiteFooter />
    </div>
  );
}
