import type { HTMLAttributes, ReactNode } from 'react';
import { cn } from './cn';

export interface CardProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  title?: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
}

/** A titled section on a white surface. */
export function Card({ title, description, actions, className, children, ...props }: CardProps) {
  return (
    <section
      className={cn('rounded-lg border border-border bg-surface p-5 sm:p-6', className)}
      {...props}
    >
      {title || actions ? (
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            {title ? <h2 className="font-semibold">{title}</h2> : null}
            {description ? (
              <p className="mt-1 text-sm text-muted-foreground">{description}</p>
            ) : null}
          </div>
          {actions}
        </div>
      ) : null}
      <div className={title || actions ? 'mt-4' : undefined}>{children}</div>
    </section>
  );
}
