'use client';

import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

export function VerifyLookupForm({ initialCode = '' }: { initialCode?: string }) {
  const router = useRouter();
  const [code, setCode] = useState(initialCode);
  const [error, setError] = useState<string | null>(null);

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

  return (
    <form onSubmit={handleSubmit} className="space-y-2">
      <div className="flex flex-col gap-2.5 sm:flex-row">
        <Input
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="Enter certificate code (e.g. VA-COM-A1B2C3)"
          className="font-mono uppercase"
          aria-label="Certificate Code"
        />
        <Button type="submit" className="shrink-0">
          <i className="bi bi-patch-check" />
          Verify Certificate
        </Button>
      </div>
      {error && <p className="m-0 text-[12.5px] text-[var(--err)]">{error}</p>}
    </form>
  );
}
