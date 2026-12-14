import { Button } from '@nearfeeds/ui';
import type { ReactNode } from 'react';

export function SubmitButton({ pending, children }: { pending: boolean; children: ReactNode }) {
  return (
    <Button type="submit" size="lg" className="w-full" disabled={pending} aria-busy={pending}>
      {pending ? 'Please wait...' : children}
    </Button>
  );
}
