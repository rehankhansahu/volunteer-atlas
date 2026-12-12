'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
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
    <div className="flex min-h-screen items-center justify-center bg-[var(--bg-base)] px-4">
      <div className="w-full max-w-[400px] rounded-[14px] border border-[var(--border)] bg-[var(--bg-card)] p-8 text-center">
        {error ? (
          <>
            <div className="mb-3 text-[28px] text-[#ef4444]">
              <i className="bi bi-exclamation-circle" />
            </div>
            <h1 className="mb-2 text-[18px] font-bold">Sign-In Failed</h1>
            <p className="mb-4 text-[13.5px] text-[var(--text-sub)]">{error}</p>
            <a
              href="/volunteer/login"
              className="inline-block rounded-[8px] bg-[var(--accent)] px-4 py-2 text-[13.5px] font-semibold text-white no-underline"
            >
              Back to Login
            </a>
          </>
        ) : (
          <>
            <div className="mb-3 text-[28px] text-[var(--accent)]">
              <i className="bi bi-shield-check" />
            </div>
            <h1 className="mb-1 text-[18px] font-bold">Completing Google Sign-In</h1>
            <p className="text-[13.5px] text-[var(--text-muted)]">
              Securing your Volunteer Atlas session...
            </p>
          </>
        )}
      </div>
    </div>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense
      fallback={
        <div className="flex min-h-screen items-center justify-center bg-[var(--bg-base)] text-[var(--text-muted)]">
          Loading...
        </div>
      }
    >
      <CallbackInner />
    </Suspense>
  );
}
