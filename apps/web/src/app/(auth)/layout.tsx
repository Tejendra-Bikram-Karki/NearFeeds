import type { ReactNode } from 'react';
import { Logo } from '../../components/logo';

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-dvh flex-col items-center px-4 py-10 sm:py-16">
      <Logo />
      <main className="mt-8 w-full max-w-md rounded-lg border border-border bg-surface p-6 sm:p-8">
        {children}
      </main>
    </div>
  );
}
