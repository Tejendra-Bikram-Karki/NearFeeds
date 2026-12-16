import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppHeader } from '../../components/app-header';
import { BottomNav } from '../../components/bottom-nav';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader />
      {/* On phones the bottom tab bar covers the last 4.5rem, plus the home-bar inset. */}
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 pt-6 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:px-6 md:py-8">
        {children}
      </main>
      <BottomNav />
    </div>
  );
}

/** Signed-in and sign-in pages stay out of search results. */
export const metadata: Metadata = { robots: { index: false, follow: false } };
