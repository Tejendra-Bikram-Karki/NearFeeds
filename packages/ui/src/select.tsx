import { forwardRef, type SelectHTMLAttributes } from 'react';
import { cn } from './cn';

export type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = forwardRef<HTMLSelectElement, SelectProps>(function Select(
  { className, ...props },
  ref,
) {
  return (
    <select
      ref={ref}
      className={cn(
        'h-11 w-full rounded-lg border border-border bg-surface px-3 text-base text-foreground focus-visible:border-primary focus-visible:outline-2 focus-visible:outline-primary/30 aria-[invalid=true]:border-danger sm:text-sm',
        className,
      )}
      {...props}
    />
  );
});
