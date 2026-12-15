'use client';

import './globals.css';
import { ErrorState } from '../components/error-state';

/** Last-resort fallback when the root layout itself fails. */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="min-h-dvh font-sans" suppressHydrationWarning>
        <title>NearFeeds is temporarily unavailable</title>
        <ErrorState onRetry={retry} />
      </body>
    </html>
  );
}
