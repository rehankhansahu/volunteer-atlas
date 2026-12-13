'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { SpotlightCard } from '@/components/clean-pro';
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
        router.replace(
          res.data.user.role === 'VOLUNTEER' ? '/volunteer/dashboard' : '/admin/dashboard'
        );
      } catch {
        setError('Failed to complete Google sign-in. Please try again.');
      }
    })();
  }, [searchParams, router, setSession]);

  return (
    <div className="flex min-h-screen items-center justify-center px-4">
      <SpotlightCard spotlight={false} className="w-full max-w-[400px] p-8 text-center">
        {error ? (
          <>
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--err-border)] bg-[var(--err-soft)] text-[22px] text-[var(--err)]">
              <i className="bi bi-exclamation-circle" />
            </div>
            <h1 className="mb-2 text-[20px] font-bold text-[var(--tx)]">Sign-In Failed</h1>
            <p className="mb-5 text-[13.5px] text-[var(--mu)]">{error}</p>
            <Link href="/volunteer/login" className="btn-clean no-underline">
              Back to Login
            </Link>
          </>
        ) : (
          <>
            <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[22px] text-[var(--ac)]">
              <i className="bi bi-shield-check" />
            </div>
            <h1 className="mb-1 text-[20px] font-bold text-[var(--tx)]">
              Completing Google Sign-In
            </h1>
            <p className="m-0 text-[13.5px] text-[var(--mu)]">
              Securing your Volunteer Atlas session...
            </p>
          </>
        )}
      </SpotlightCard>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center text-[var(--mu)]">
          Loading...
        </div>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
