import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const buttonVariants = cva(
  'inline-flex items-center justify-center gap-1.5 rounded-[8px] font-semibold transition-all duration-150 cursor-pointer disabled:pointer-events-none disabled:opacity-50 whitespace-nowrap',
  {
    variants: {
      variant: {
        primary:
          'bg-[var(--tx)] text-[var(--bg)] border border-[var(--tx)] hover:opacity-85 hover:-translate-y-px active:scale-[0.97]',
        accent:
          'bg-[var(--ac)] text-white border border-[var(--ac)] hover:bg-[var(--ac-hover)] hover:-translate-y-px active:scale-[0.97]',
        success:
          'bg-[var(--ok)] text-white border border-[var(--ok)] hover:opacity-90 active:scale-[0.97]',
        danger:
          'bg-[var(--err)] text-white border border-[var(--err)] hover:opacity-90 active:scale-[0.97]',
        warning:
          'bg-[var(--warn)] text-white border border-[var(--warn)] hover:opacity-90 active:scale-[0.97]',
        info: 'bg-[var(--info)] text-white border border-[var(--info)] hover:opacity-90 active:scale-[0.97]',
        outline:
          'bg-[var(--sf)] border border-[var(--bd)] text-[var(--tx)] font-medium hover:border-[var(--ac)] hover:text-[var(--ac)] hover:bg-[var(--ac-soft)]',
        outlineDanger:
          'bg-transparent border border-[var(--err-border)] text-[var(--err)] font-medium hover:bg-[var(--err-soft)]',
        outlinePrimary:
          'bg-transparent border border-[var(--ac-border)] text-[var(--ac)] font-medium hover:bg-[var(--ac)] hover:text-white',
        ghost:
          'bg-transparent border border-transparent text-[var(--mu)] font-medium hover:bg-[var(--ac-soft)] hover:text-[var(--tx)]',
      },
      size: {
        sm: 'px-3 py-1.5 text-[12.5px]',
        md: 'px-4 py-2 text-[13.5px]',
        lg: 'px-5 py-2.5 text-[15px]',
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
