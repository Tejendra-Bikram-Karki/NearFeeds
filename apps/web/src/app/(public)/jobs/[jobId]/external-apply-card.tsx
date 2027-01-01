import { Card, buttonVariants } from '@nearfeeds/ui';
import type { PublicJob } from '@/lib/types';

/** Applying to a job that came from another site happens on that site. */
export function ExternalApplyCard({ external }: { external: NonNullable<PublicJob['external']> }) {
  return (
    <Card title="Apply">
      <a
        href={external.applyUrl}
        target="_blank"
        rel="noopener nofollow"
        className={`${buttonVariants()} w-full`}
      >
        Apply on {external.sourceName} <span className="sr-only">(opens in a new tab)</span>
      </a>
      <p className="mt-3 text-xs text-muted-foreground">
        This job comes from{' '}
        <a
          href={external.applyUrl}
          target="_blank"
          rel="noopener nofollow"
          className="font-medium underline"
        >
          {external.sourceName}
        </a>
        . The employer is not on NearFeeds, so check the details there before you apply, and never
        pay to get a job.
      </p>
    </Card>
  );
}
