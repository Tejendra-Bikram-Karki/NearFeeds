import type { Metadata } from 'next';
import { TeamPanel } from './team-panel';

export const metadata: Metadata = { title: 'Team' };

export default function TeamPage() {
  return <TeamPanel />;
}
