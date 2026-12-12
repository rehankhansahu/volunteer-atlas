import * as React from 'react';
import { cn } from '@/lib/utils';

const baseFieldClass =
  'w-full rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 py-2 text-[14px] text-[var(--tx)] placeholder:text-[var(--mu)] transition-colors focus:border-[var(--ac)] focus:outline-none focus:ring-2 focus:ring-[var(--ac-soft)] disabled:opacity-60';

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input ref={ref} className={cn(baseFieldClass, className)} {...props} />
));
Input.displayName = 'Input';

export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select ref={ref} className={cn(baseFieldClass, className)} {...props} />
));
Select.displayName = 'Select';

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea ref={ref} className={cn(baseFieldClass, className)} {...props} />
));
Textarea.displayName = 'Textarea';
