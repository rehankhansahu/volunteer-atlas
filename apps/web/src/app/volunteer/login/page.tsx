'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { PublicNav } from '@/components/layouts/public-nav';
import { useAuth } from '@/components/providers';
import { TenantSelector } from '@/components/tenant-selector';
import { Input } from '@/components/ui/input';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

const loginSchema = z.object({
  email: z.string().trim().email('Please enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginFormValues = z.infer<typeof loginSchema>;

export default function VolunteerLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{
        data: { accessToken: string; user: AuthUser; tenant: TenantItem };
      }>('/auth/login', {
        method: 'POST',
        tenantSlug,
        skipAuthRefresh: true,
        body: JSON.stringify({
          tenantSlug,
          email: values.email,
          password: values.password,
        }),
      });
      setSession(res.data);
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext =
        nextParam && nextParam.startsWith('/volunteer') ? nextParam : '/volunteer/dashboard';
      router.push(safeNext);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Unable to sign in');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <PublicNav />
      <div className="flex min-h-[calc(100vh-56px)] items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px] rounded-[14px] border border-[var(--border)] bg-[var(--bg-card)] px-9 py-10 shadow-sm">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-[10px] bg-[var(--accent-light)] text-[20px] text-[var(--accent)]">
            <i className="bi bi-box-arrow-in-right" />
          </div>
          <h1 className="mb-1 text-[22px] font-bold text-[var(--text-primary)]">Welcome back</h1>
          <p className="mb-7 text-[14px] text-[var(--text-sub)]">
            Sign in to your Volunteer Atlas account.
          </p>

          {serverError && (
            <div className="mb-5 rounded-[8px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-[13.5px] text-[#ef4444]">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <TenantSelector value={tenantSlug} onChange={setTenantSlug} />

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-sub)]">
                Email Address
              </label>
              <Input
                type="email"
                placeholder="ayesha.khan@comsats-welfare.org"
                {...register('email')}
              />
              {errors.email && (
                <p className="mt-1 text-[12px] text-[#ef4444]">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-sub)]">
                Password
              </label>
              <Input type="password" placeholder="Your password" {...register('password')} />
              {errors.password && (
                <p className="mt-1 text-[12px] text-[#ef4444]">{errors.password.message}</p>
              )}
            </div>

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full cursor-pointer rounded-[8px] border-0 bg-[var(--accent)] py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[var(--accent-hover)] disabled:opacity-60"
            >
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[12px] text-[var(--text-muted)]">
            <span className="h-px flex-1 bg-[var(--border)]" />
            <span>OR</span>
            <span className="h-px flex-1 bg-[var(--border)]" />
          </div>

          <a
            href={`/api/v1/auth/oauth/google?tenant=${encodeURIComponent(tenantSlug)}`}
            className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--border)] bg-transparent py-2.5 text-[14px] font-medium text-[var(--text-primary)] no-underline transition-colors hover:border-[var(--accent)] hover:bg-[var(--accent-light)]"
          >
            <i className="bi bi-google text-[var(--accent)]" />
            <span>Continue with Google</span>
          </a>

          <hr className="my-5 border-[var(--border)]" />
          <div className="text-center text-[13.5px] text-[var(--text-muted)]">
            Don&apos;t have an account?{' '}
            <Link
              href="/volunteer/register"
              className="font-medium text-[var(--accent)] no-underline hover:underline"
            >
              Register free
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
