import { APP_NAME, APP_TAGLINE } from '@nearfeeds/constants';
import type { Metadata, Viewport } from 'next';
import { Inter } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: `${APP_NAME} - ${APP_TAGLINE}`, template: `%s | ${APP_NAME}` },
  description: 'Find jobs near you and nearby candidates. Location-first recruitment for Nepal.',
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
