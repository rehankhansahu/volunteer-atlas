import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'border-[var(--ac)] bg-[var(--ac)] text-white',
        success: 'border-[var(--ok-border)] bg-[var(--ok-soft)] text-[var(--ok)]',
        danger: 'border-[var(--err-border)] bg-[var(--err-soft)] text-[var(--err)]',
        warning: 'border-[var(--warn-border)] bg-[var(--warn-soft)] text-[var(--warn)]',
        info: 'border-[var(--info-border)] bg-[var(--info-soft)] text-[var(--info)]',
        subtle: 'border-[var(--ac-border)] bg-[var(--ac-soft)] text-[var(--ac)]',
        neutral: 'border-[var(--bd)] bg-[var(--bg)] text-[var(--mu)]',
      },
    },
    defaultVariants: {
      variant: 'primary',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant, className }))} {...props} />;
}
