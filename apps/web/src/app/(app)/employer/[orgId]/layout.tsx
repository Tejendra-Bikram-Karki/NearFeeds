import type { ReactNode } from 'react';
import { OrgShell } from './org-shell';

export default function OrganizationLayout({ children }: { children: ReactNode }) {
  return <OrgShell>{children}</OrgShell>;
}
