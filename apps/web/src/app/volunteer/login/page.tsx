'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AlertBanner, SpotlightCard } from '@/components/clean-pro';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import { useAuth } from '@/components/providers';
import { TenantSelector } from '@/components/tenant-selector';
import { Button } from '@/components/ui/button';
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
    <div className="flex min-h-screen flex-col text-[var(--tx)]">
      <PublicNav />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <SpotlightCard spotlight={false} className="w-full max-w-[420px] px-8 py-9">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[20px] text-[var(--ac)]">
            <i className="bi bi-box-arrow-in-right" />
          </div>
          <h1 className="mb-1 text-[24px] font-bold text-[var(--tx)]">Welcome back</h1>
          <p className="mb-6 text-[14px] text-[var(--mu)]">
            Sign in to your Volunteer Atlas account.
          </p>

          {serverError && (
            <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-5">
              {serverError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
            <TenantSelector value={tenantSlug} onChange={setTenantSlug} />

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                Email Address
              </label>
              <Input
                type="email"
                placeholder="ayesha.khan@comsats-welfare.org"
                {...register('email')}
              />
              {errors.email && (
                <p className="mt-1 text-[12px] text-[var(--err)]">{errors.email.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                Password
              </label>
              <Input type="password" placeholder="Your password" {...register('password')} />
              {errors.password && (
                <p className="mt-1 text-[12px] text-[var(--err)]">{errors.password.message}</p>
              )}
            </div>

            <Button type="submit" disabled={isSubmitting} className="w-full py-2.5 text-[15px]">
              {isSubmitting ? 'Signing in...' : 'Sign In'}
            </Button>
          </form>

          <div className="my-4 flex items-center gap-3 text-[12px] text-[var(--mu)]">
            <span className="h-px flex-1 bg-[var(--bd)]" />
            <span>OR</span>
            <span className="h-px flex-1 bg-[var(--bd)]" />
          </div>

          <a
            href={`/api/v1/auth/oauth/google?tenant=${encodeURIComponent(tenantSlug)}`}
            className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] py-2.5 text-[14px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac)]"
          >
            <i className="bi bi-google text-[var(--ac)]" />
            <span>Continue with Google</span>
          </a>

          <hr className="my-5 border-[var(--bd)]" />
          <div className="text-center text-[13.5px] text-[var(--mu)]">
            Don&apos;t have an account?{' '}
            <Link
              href="/volunteer/register"
              className="font-medium text-[var(--ac)] no-underline hover:underline"
            >
              Register free
            </Link>
          </div>
        </SpotlightCard>
      </div>
      <PublicFooter />
    </div>
  );
}
