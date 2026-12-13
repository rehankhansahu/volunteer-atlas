'use client';

import { useRouter } from 'next/navigation';
import { useId, useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

export function VerifyLookupForm({
  initialCode = '',
  variant = 'default',
  compact = false,
}: {
  initialCode?: string;
  variant?: 'default' | 'underline';
  compact?: boolean;
}) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);
  const inputId = useId();
  const errorId = `${inputId}-error`;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim().toUpperCase();
    if (!trimmed) {
      setError('Please enter a certificate code (e.g. VA-COM-1A2B3C)');
      return;
    }
    setError(null);
    router.push(`/verify/${encodeURIComponent(trimmed)}`);
  };

  if (variant === 'underline') {
    return (
      <form onSubmit={handleSubmit} className={compact ? 'space-y-2' : 'space-y-3'}>
        <div>
          <label
            htmlFor={inputId}
            className={cn(
              'block font-medium text-[var(--mu)]',
              compact ? 'mb-0.5 text-[11.5px]' : 'mb-1 text-[12.5px]'
            )}
          >
            Certificate Code
          </label>
          <div className="flex flex-col gap-2.5 sm:flex-row sm:items-end">
            <input
              id={inputId}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="e.g. VA-COM-000001"
              aria-invalid={error ? 'true' : undefined}
              aria-describedby={error ? errorId : undefined}
              className="auth-underline-input flex-1 font-mono text-[13.5px] uppercase placeholder:normal-case"
            />
            <Button type="submit" size={compact ? 'sm' : 'md'} className="shrink-0">
              <i className="bi bi-patch-check" aria-hidden="true" />
              <span>Verify Certificate</span>
            </Button>
          </div>
        </div>
        {error && (
          <p id={errorId} role="alert" className="m-0 text-[12px] text-[var(--err-text)]">
            {error}
          </p>
        )}
      </form>
    );
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          id={inputId}
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter certificate code (e.g. VA-COM-A1B2C3)"
          className="font-mono uppercase"
          aria-label="Certificate Code"
        />
        <Button type="submit" className="shrink-0">
          <i className="bi bi-patch-check" aria-hidden="true" />
          Verify Certificate
        </Button>
      </div>
      {error && (
        <p role="alert" className="m-0 text-[12.5px] text-[var(--err-text)]">
          {error}
        </p>
      )}
    </form>
  );
}
