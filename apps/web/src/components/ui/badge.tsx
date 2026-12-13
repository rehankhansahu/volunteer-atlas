import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[6px] border px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'border-[var(--ac-solid)] bg-[var(--ac-solid)] text-white',
        success: 'border-[var(--ok-border)] bg-[var(--ok-tint)] text-[var(--ok-text)]',
        danger: 'border-[var(--err-border)] bg-[var(--err-tint)] text-[var(--err-text)]',
        warning: 'border-[var(--warn-border)] bg-[var(--warn-tint)] text-[var(--warn-text)]',
        info: 'border-[var(--info-border)] bg-[var(--info-tint)] text-[var(--info-text)]',
        subtle: 'border-[var(--ac-border)] bg-[var(--ac-tint)] text-[var(--ac-text)]',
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
