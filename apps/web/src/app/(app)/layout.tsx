import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AppHeader } from '../../components/app-header';

export default function AppLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col">
      <AppHeader />
      <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8 sm:px-6">{children}</main>
    </div>
  );
}

/** Signed-in and sign-in pages stay out of search results. */
export const metadata: Metadata = { robots: { index: false, follow: false } };
