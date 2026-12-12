import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center rounded-[6px] px-2 py-0.5 text-[11.5px] font-semibold whitespace-nowrap',
  {
    variants: {
      variant: {
        primary: 'bg-[#6366f1] text-white',
        success: 'bg-[#16a34a] text-white',
        danger: 'bg-[#dc2626] text-white',
        warning: 'bg-[#d97706] text-white',
        info: 'bg-[#0891b2] text-white',
        subtle:
          'bg-[var(--accent-light)] text-[var(--accent)] border border-[var(--accent-border)]',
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
