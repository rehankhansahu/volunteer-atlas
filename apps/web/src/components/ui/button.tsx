import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-[7px] font-medium transition-all cursor-pointer disabled:pointer-events-none disabled:opacity-55 whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--accent)] text-white hover:bg-[var(--accent-hover)] border border-[var(--accent)]',
        success: 'bg-[#16a34a] text-white hover:bg-[#15803d] border border-[#16a34a]',
        danger: 'bg-[#dc2626] text-white hover:bg-[#b91c1c] border border-[#dc2626]',
        warning: 'bg-[#d97706] text-white hover:bg-[#b45309] border border-[#d97706]',
        info: 'bg-[#0891b2] text-white hover:bg-[#0e7490] border border-[#0891b2]',
        outline:
          'bg-transparent border border-[var(--border)] text-[var(--text-sub)] hover:border-[var(--accent)] hover:text-[var(--accent)] hover:bg-[var(--accent-light)]',
        outlineDanger:
          'bg-transparent border border-[#ef4444]/40 text-[#ef4444] hover:bg-[#ef4444]/10',
        outlinePrimary:
          'bg-transparent border border-[var(--accent)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-white',
        ghost:
          'bg-transparent border border-transparent text-[var(--text-sub)] hover:bg-[var(--accent-light)] hover:text-[var(--accent)]',
      },
      size: {
        sm: 'px-3 py-1.5 text-[12.5px]',
        md: 'px-4 py-2 text-[13.5px]',
        lg: 'px-6 py-3 text-[15px] font-semibold rounded-[8px]',
      },
    },
    defaultVariants: {
      variant: 'primary',
      size: 'md',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>, VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button ref={ref} className={cn(buttonVariants({ variant, size, className }))} {...props} />
  )
);
Button.displayName = 'Button';
