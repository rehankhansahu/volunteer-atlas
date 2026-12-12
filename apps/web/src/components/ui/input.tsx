import * as React from 'react';
import { cn } from '@/lib/utils';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      'w-full rounded-[8px] border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-[14px] text-[var(--input-color)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none focus:ring-3 focus:ring-[#6366f1]/15 transition-all',
      className
    )}
    {...props}
  />
));
Input.displayName = 'Input';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      'w-full rounded-[8px] border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-[14px] text-[var(--input-color)] focus:border-[var(--accent)] focus:outline-none focus:ring-3 focus:ring-[#6366f1]/15 transition-all',
      className
    )}
    {...props}
  />
));
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      'w-full rounded-[8px] border border-[var(--input-border)] bg-[var(--input-bg)] px-3 py-2 text-[14px] text-[var(--input-color)] placeholder:text-[var(--placeholder)] focus:border-[var(--accent)] focus:outline-none focus:ring-3 focus:ring-[#6366f1]/15 transition-all',
      className
    )}
    {...props}
  />
));
Textarea.displayName = 'Textarea';
