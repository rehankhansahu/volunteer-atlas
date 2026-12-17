'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { AuthShell } from '@/components/auth/auth-shell';
import { useAuth } from '@/components/providers';
import { apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

function CallbackInner() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const { setSession } = useAuth();
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const errParam = searchParams.get('error');
    if (errParam) {
      setError('Google sign-in was cancelled or denied.');
      return;
    }

    const code = searchParams.get('code');
    if (!code) {
      setError('Missing OAuth exchange code.');
      return;
    }

    void (async () => {
      try {
        const res = await apiFetch<{
          data: { accessToken: string; user: AuthUser; tenant: TenantItem };
        }>('/auth/oauth/exchange', {
          method: 'POST',
          skipAuthRefresh: true,
          body: JSON.stringify({ code }),
        });
        setSession(res.data);
        const rawNext = searchParams.get('next');
        const isVolunteer = res.data.user.role === 'VOLUNTEER';
        const safeNext =
          rawNext &&
          !rawNext.startsWith('//') &&
          ((isVolunteer && rawNext.startsWith('/volunteer')) ||
            (!isVolunteer && rawNext.startsWith('/admin')))
            ? rawNext
            : isVolunteer
              ? '/volunteer/dashboard'
              : '/admin/dashboard';
        if (isVolunteer && res.data.user.profileCompleted === false) {
          const cpParams = new URLSearchParams();
          if (safeNext && safeNext !== '/volunteer/dashboard') {
            cpParams.set('next', safeNext);
          }
          const qs = cpParams.toString();
          router.replace(`/volunteer/complete-profile${qs ? `?${qs}` : ''}`);
          return;
        }
        router.replace(safeNext);
      } catch {
        setError('Failed to complete Google sign-in. Please try again.');
      }
    })();
  }, [searchParams, router, setSession]);

  return (
    <AuthShell variant="callback">
      <div className="mx-auto w-full max-w-[380px] py-4 text-center">
        {error ? (
          <>
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--err-border)] bg-[var(--err-tint)] text-[22px] text-[var(--err-text)]">
              <i className="bi bi-exclamation-circle" aria-hidden="true" />
            </div>
            <h1 className="mb-1.5 text-[22px] font-bold text-[var(--tx)]">Sign-In Failed</h1>
            <p className="mb-5 text-[13.5px] leading-relaxed text-[var(--mu)]">{error}</p>
            <div className="flex flex-wrap items-center justify-center gap-2.5">
              <Link href="/volunteer/login" className="btn-clean no-underline">
                Back to Login
              </Link>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-4 py-2 text-[13.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
              >
                Home
              </Link>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--ac-border)] bg-[var(--ac-tint)] text-[22px] text-[var(--ac-text)]">
              <i className="bi bi-shield-check" aria-hidden="true" />
            </div>
            <h1 className="mb-1.5 text-[22px] font-bold text-[var(--tx)]">
              Completing Google Sign-In
            </h1>
            <p className="m-0 text-[13.5px] text-[var(--mu)]">
              Securing your Volunteer Atlas session...
            </p>
          </>
        )}
      </div>
    </AuthShell>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <AuthShell variant="callback">
          <div className="mx-auto w-full max-w-[380px] py-4 text-center text-[13.5px] text-[var(--mu)]">
            Completing sign-in...
          </div>
        </AuthShell>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
