'use client';

import { Icon } from '@/components/icon';
import { MODULE_INFO, type PlatformModule } from '@nearfeeds/constants';
import { buttonVariants } from '@nearfeeds/ui';
import type { Route } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { usePlatformConfig } from '../lib/platform';

/**
 * Shows its children while a part of NearFeeds is switched on, and a calm
 * notice when an admin has switched it off.
 */
export function ModuleGate({ module, children }: { module: PlatformModule; children: ReactNode }) {
  const config = usePlatformConfig();
  if (config.modules[module] !== false) return <>{children}</>;
  return <ModuleOff module={module} />;
}

export function ModuleOff({ module }: { module: PlatformModule }) {
  return (
    <div
      role="status"
      className="mx-auto flex max-w-lg flex-col items-center gap-4 rounded-2xl border border-border bg-surface px-6 py-14 text-center"
    >
      <span
        aria-hidden
        className="flex size-14 items-center justify-center rounded-2xl bg-primary-soft text-2xl"
      >
        <Icon name="wrench" />
      </span>
      <h1 className="text-xl font-semibold tracking-tight">
        {MODULE_INFO[module].label} is switched off for now
      </h1>
      <p className="text-sm text-muted-foreground">
        The NearFeeds team has paused this part of the site. Everything you posted is safe and will
        be back when it is switched on again.
      </p>
      <div className="flex flex-wrap justify-center gap-2">
        <Link href={'/dashboard' as Route} className={buttonVariants()}>
          Go to home
        </Link>
        <Link href="/jobs" className={buttonVariants({ variant: 'outline' })}>
          Find jobs near you
        </Link>
      </div>
    </div>
  );
}
