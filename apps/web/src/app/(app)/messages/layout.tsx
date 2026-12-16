import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { ModuleGate } from '../../../components/module-gate';
import { MessagesShell } from './messages-shell';

export const metadata: Metadata = { title: 'Messages' };

export default function MessagesLayout({ children }: { children: ReactNode }) {
  return (
    <ModuleGate module="messages">
      <MessagesShell>{children}</MessagesShell>
    </ModuleGate>
  );
}
