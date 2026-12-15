import type { Metadata } from 'next';
import { EmployerHome } from './employer-home';

export const metadata: Metadata = { title: 'Organization' };

export default function EmployerPage() {
  return <EmployerHome />;
}
