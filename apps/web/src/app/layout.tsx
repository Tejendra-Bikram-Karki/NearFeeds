import { APP_NAME, APP_TAGLINE } from '@nearfeeds/constants';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import { siteUrl } from '@/lib/seo';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

const description =
  'Find jobs near you and hire people around you. NearFeeds ranks jobs by fit and distance across Nepal, from Kathmandu to every district.';

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl()),
  title: { default: `${APP_NAME} - ${APP_TAGLINE}`, template: `%s | ${APP_NAME}` },
  description,
  applicationName: APP_NAME,
  keywords: [
    'jobs in Nepal',
    'jobs near me',
    'Kathmandu jobs',
    'Pokhara jobs',
    'hiring in Nepal',
    'local jobs',
    'recruitment Nepal',
  ],
  alternates: { canonical: '/' },
  openGraph: {
    type: 'website',
    siteName: APP_NAME,
    locale: 'en_NP',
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
    <html lang="en" className={inter.variable}>
      <body className="min-h-dvh font-sans">{children}</body>
    </html>
  );
}
