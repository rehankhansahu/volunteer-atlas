'use client';

import Link from 'next/link';
import { SpotlightCard } from '@/components/clean-pro';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import { Button } from '@/components/ui/button';

export default function GlobalErrorPage({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-dvh flex-col">
      <PublicNav />
      <main className="mx-auto flex w-full max-w-[720px] flex-1 items-center px-5 py-12">
        <SpotlightCard className="w-full border-[var(--err-border)] p-8 text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--err-tint)] text-[22px] text-[var(--err-text)]">
            <i className="bi bi-exclamation-octagon" />
          </div>
          <h1 className="mb-2 text-[26px] font-bold text-[var(--tx)]">Something went wrong</h1>
          <p className="mx-auto mb-5 max-w-md text-[14px] text-[var(--mu)]">
            An unexpected error occurred while loading this page. Try again or return home.
          </p>
          <div className="flex flex-wrap justify-center gap-2.5">
            <Button onClick={reset}>
              <i className="bi bi-arrow-clockwise" />
              Try Again
            </Button>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-4 py-2 text-[13.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
            >
              <i className="bi bi-house" />
              Home
            </Link>
          </div>
        </SpotlightCard>
      </main>
      <PublicFooter />
    </div>
  );
}
