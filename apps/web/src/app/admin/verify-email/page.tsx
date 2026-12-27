'use client';

import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { apiFetch, ApiError } from '@/lib/api';
import { isWakeableError } from '@/lib/warmup';

const MAX_ATTEMPTS = 3;

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get('token')?.trim() ?? '';

  const [state, setState] = useState<'loading' | 'success' | 'error'>(token ? 'loading' : 'error');
  const [message, setMessage] = useState<string>(
    token
      ? 'Verifying your email...'
      : 'Verification token is missing. Please open the full link from your email.'
  );
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;

    const run = async () => {
      const slowTimer = window.setTimeout(() => {
        if (!cancelled) {
          setNotice('Server jag raha hai, 30-60 second lag sakte hain...');
        }
      }, 3_000);

      try {
        for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt += 1) {
          try {
            const res = await apiFetch<{ data: { message: string } }>(
              `/org-registrations/verify-email?token=${encodeURIComponent(token)}`,
              { method: 'GET', skipAuthRefresh: true }
            );
            if (!cancelled) {
              setNotice(null);
              setState('success');
              setMessage(
                res.data.message ||
                  'Email verified successfully! Your organization request is now pending SuperAdmin review.'
              );
            }
            return;
          } catch (err) {
            const status = err instanceof ApiError ? err.status : undefined;
            if (attempt < MAX_ATTEMPTS && isWakeableError(status, err)) {
              if (!cancelled) {
                setNotice(
                  `Server jag raha hai, dobara koshish ho rahi hai... (${attempt}/${MAX_ATTEMPTS - 1})`
                );
              }
              await new Promise((r) => setTimeout(r, 2_500));
              continue;
            }
            if (!cancelled) {
              setNotice(null);
              setState('error');
              setMessage(
                err instanceof ApiError
                  ? err.message
                  : 'Verification link is invalid or has expired.'
              );
            }
            return;
          }
        }
      } finally {
        window.clearTimeout(slowTimer);
      }
    };

    void run();
    return () => {
      cancelled = true;
    };
  }, [token]);

  return (
    <AuthShell variant="admin" hideAdminLink>
      <div className="mx-auto w-full max-w-[430px] text-center">
        <div className="mb-4">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-full border border-[var(--ac-border)] bg-[var(--ac-tint)] text-[var(--ac-text)]">
            <i
              className={`bi text-[22px] ${
                state === 'loading'
                  ? 'bi-arrow-repeat animate-spin'
                  : state === 'success'
                    ? 'bi-patch-check'
                    : 'bi-exclamation-triangle'
              }`}
              aria-hidden="true"
            />
          </div>
          <h1 className="m-0 text-[24px] font-bold tracking-[-0.025em] text-[var(--tx)]">
            {state === 'loading'
              ? 'Verifying your email...'
              : state === 'success'
                ? 'Email Verified'
                : 'Verification Failed'}
          </h1>
        </div>

        {notice && (
          <AlertBanner tone="warning" icon="bi-hourglass-split" className="mb-3 text-left">
            {notice}
          </AlertBanner>
        )}

        <AlertBanner
          tone={state === 'success' ? 'success' : state === 'error' ? 'danger' : 'info'}
          icon={
            state === 'success'
              ? 'bi-check-circle'
              : state === 'error'
                ? 'bi-x-circle'
                : 'bi-envelope-check'
          }
          className="mb-5 text-left"
        >
          {message}
        </AlertBanner>

        <div className="flex flex-wrap justify-center gap-2.5">
          <Link
            href="/admin/login"
            className="inline-flex items-center gap-1.5 rounded-[8px] bg-[var(--tx)] px-4 py-2 text-[13.5px] font-semibold text-[var(--bg)] no-underline transition-all hover:-translate-y-px hover:opacity-85"
          >
            <i className="bi bi-box-arrow-in-right" aria-hidden="true" />
            Go to Admin Login
          </Link>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-4 py-2 text-[13.5px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
          >
            Home
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}

export default function AdminVerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <AuthShell variant="admin" hideAdminLink>
          <div className="py-10 text-center text-[14px] text-[var(--mu)]">
            Verifying your email...
          </div>
        </AuthShell>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
