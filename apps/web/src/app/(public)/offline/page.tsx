import { Icon } from '@/components/icon';
import type { Metadata } from 'next';
import Link from 'next/link';
import { Logo } from '@/components/logo';

export const metadata: Metadata = { title: 'You are offline', robots: { index: false } };

/** Shown by the service worker when a page can't load because there is no connection. */
export default function OfflinePage() {
  return (
    <main className="nf-hero-soft flex min-h-dvh flex-col items-center justify-center gap-6 px-6 text-center">
      <Logo />
      <div className="nf-card max-w-md p-8">
        <p className="text-4xl" aria-hidden>
          <Icon name="wifi-off" />
        </p>
        <h1 className="mt-3 text-2xl font-bold tracking-tight">No internet connection</h1>
        <p className="mt-2 text-muted-foreground">
          Check your Wi-Fi or mobile data. NearFeeds will be right here when you are back online.
        </p>
        <Link
          href="/"
          prefetch={false}
          className="mt-6 inline-flex rounded-xl bg-primary px-5 py-2.5 font-medium text-white shadow-sm"
        >
          Try again
        </Link>
      </div>
    </main>
  );
}
