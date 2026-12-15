import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { EarnShell } from './earn-shell';

export const metadata: Metadata = { title: 'Earn' };

export default function EarnLayout({ children }: { children: ReactNode }) {
  return <EarnShell>{children}</EarnShell>;
}
