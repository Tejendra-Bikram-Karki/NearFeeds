import { APP_NAME, APP_TAGLINE } from '@nearfeeds/constants';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { AnnouncementBanner } from '@/components/announcement-banner';
import { ConnectionBanner } from '@/components/connection-banner';
import { siteUrl } from '@/lib/seo';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

const description =
  'Find jobs, places and people near you, anywhere in the world. NearFeeds ranks jobs by fit and distance and shows cafés, stays, shops and communities around you.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${APP_NAME} - ${APP_TAGLINE}`, template: `%s | ${APP_NAME}` },
  description,
  applicationName: APP_NAME,
  keywords: [
    'jobs near me',
    'job vacancy near me',
    'hiring near me',
    'part time jobs near me',
    'jobs in Nepal',
    'jobs in Kathmandu',
    'local jobs',
    'places near me',
    'cafes near me',
    'hotels near me',
    'local community',
    'walking partners near me',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: APP_NAME,
    locale: 'en_US',
    title: `${APP_NAME} - ${APP_TAGLINE}`,
    description,
  },
  twitter: { card: 'summary_large_image' },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: '#6629fa',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    // Browser extensions such as Grammarly add attributes to <html> and <body> before
    // React loads; that is not a real mismatch, so it is not reported.
    <html lang="en" className={inter.variable} suppressHydrationWarning>
      <body className="min-h-dvh font-sans" suppressHydrationWarning>
        <ConnectionBanner />
        <AnnouncementBanner />
        {children}
      </body>
    </html>
  );
}
