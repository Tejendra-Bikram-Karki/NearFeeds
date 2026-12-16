import type { ReactNode } from 'react';
import { ModuleGate } from '../../../components/module-gate';

export default function FeedLayout({ children }: { children: ReactNode }) {
  return <ModuleGate module="feed">{children}</ModuleGate>;
}
