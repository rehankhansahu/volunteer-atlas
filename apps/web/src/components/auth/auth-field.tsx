'use client';

import React, { useId, useState } from 'react';
import { cn } from '@/lib/utils';

export interface AuthFieldProps extends React.InputHTMLAttributes<HTMLInputElement> {
  label: string;
  error?: string;
  requiredMark?: boolean;
  compact?: boolean;
  wrapperClassName?: string;
}

export const AuthField = React.forwardRef<HTMLInputElement, AuthFieldProps>(
  ({ label, error, requiredMark, compact, id, className, wrapperClassName, ...props }, ref) => {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const errorId = `${fieldId}-error`;

    return (
      <div className={wrapperClassName}>
        <label
          htmlFor={fieldId}
          className={cn(
            'block font-semibold text-[var(--tx)]',
            compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13px]'
          )}
        >
          {label}
          {requiredMark && (
            <span aria-hidden="true" className="ml-0.5 text-[var(--err-text)]">
              *
            </span>
          )}
        </label>
        <input
          ref={ref}
          id={fieldId}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'h-11 px-3 text-[13.5px]',
            compact && 'h-10 px-3 text-[13.5px]',
            error && 'border-[var(--err)]',
            className
          )}
          {...props}
        />
        {error && (
          <p id={errorId} role="alert" className="mt-1 mb-0 text-[11.5px] text-[var(--err-text)]">
            {error}
          </p>
        )}
      </div>
    );
  }
);
AuthField.displayName = 'AuthField';

export const AuthPasswordField = React.forwardRef<HTMLInputElement, Omit<AuthFieldProps, 'type'>>(
  ({ label, error, requiredMark, compact, id, className, wrapperClassName, ...props }, ref) => {
    const [visible, setVisible] = useState(false);
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const errorId = `${fieldId}-error`;

    return (
      <div className={wrapperClassName}>
        <label
          htmlFor={fieldId}
          className={cn(
            'block font-semibold text-[var(--tx)]',
            compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13px]'
          )}
        >
          {label}
          {requiredMark && (
            <span aria-hidden="true" className="ml-0.5 text-[var(--err-text)]">
              *
            </span>
          )}
        </label>
        <div className="relative">
          <input
            ref={ref}
            id={fieldId}
            type={visible ? 'text' : 'password'}
            aria-invalid={error ? 'true' : undefined}
            aria-describedby={error ? errorId : undefined}
            className={cn(
              'h-11 pr-10 pl-3 text-[13.5px]',
              compact && 'h-10 pr-10 pl-3 text-[13.5px]',
              error && 'border-[var(--err)]',
              className
            )}
            {...props}
          />
          <button
            type="button"
            onClick={() => setVisible((prev) => !prev)}
            aria-label={visible ? `Hide ${label}` : `Show ${label}`}
            aria-pressed={visible}
            className="absolute top-1/2 right-1.5 z-20 flex h-7 w-7 -translate-y-1/2 cursor-pointer items-center justify-center rounded-[6px] border-0 bg-[var(--sf)] text-[14px] text-[var(--mu)] transition-colors hover:text-[var(--tx)]"
          >
            <i className={`bi ${visible ? 'bi-eye-slash' : 'bi-eye'}`} aria-hidden="true" />
          </button>
        </div>
        {error && (
          <p id={errorId} role="alert" className="mt-1 mb-0 text-[11.5px] text-[var(--err-text)]">
            {error}
          </p>
        )}
      </div>
    );
  }
);
AuthPasswordField.displayName = 'AuthPasswordField';

export interface AuthSelectFieldProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  label: string;
  error?: string;
  requiredMark?: boolean;
  compact?: boolean;
  wrapperClassName?: string;
}

export const AuthSelectField = React.forwardRef<HTMLSelectElement, AuthSelectFieldProps>(
  (
    { label, error, requiredMark, compact, id, className, wrapperClassName, children, ...props },
    ref
  ) => {
    const generatedId = useId();
    const fieldId = id ?? generatedId;
    const errorId = `${fieldId}-error`;

    return (
      <div className={wrapperClassName}>
        <label
          htmlFor={fieldId}
          className={cn(
            'block font-semibold text-[var(--tx)]',
            compact ? 'mb-1 text-[12.5px]' : 'mb-1.5 text-[13px]'
          )}
        >
          {label}
          {requiredMark && (
            <span aria-hidden="true" className="ml-0.5 text-[var(--err-text)]">
              *
            </span>
          )}
        </label>
        <select
          ref={ref}
          id={fieldId}
          aria-invalid={error ? 'true' : undefined}
          aria-describedby={error ? errorId : undefined}
          className={cn(
            'h-11 w-full rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3 text-[13.5px] text-[var(--tx)]',
            compact && 'h-10',
            error && 'border-[var(--err)]',
            className
          )}
          {...props}
        >
          {children}
        </select>
        {error && (
          <p id={errorId} role="alert" className="mt-1 mb-0 text-[11.5px] text-[var(--err-text)]">
            {error}
          </p>
        )}
      </div>
    );
  }
);
AuthSelectField.displayName = 'AuthSelectField';
