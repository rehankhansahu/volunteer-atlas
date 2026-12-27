'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth } from '@/components/providers';
import { TenantSelector } from '@/components/tenant-selector';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import { isWakeableError, warmupApiPing } from '@/lib/warmup';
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
  const [nextPath, setNextPath] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [wakeNotice, setWakeNotice] = useState<string | null>(null);

  useEffect(() => {
    warmupApiPing();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const rawNext = new URLSearchParams(window.location.search).get('next');
    if (rawNext && rawNext.startsWith('/volunteer') && !rawNext.startsWith('//')) {
      setNextPath(rawNext);
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<LoginFormValues>({
    resolver: zodResolver(loginSchema),
  });

  const onSubmit = async (values: LoginFormValues) => {
    setServerError(null);
    setWakeNotice(null);
    const slowTimer = window.setTimeout(() => {
      setWakeNotice('Server jag raha hai, 30-60 second lag sakte hain...');
    }, 3_000);
    try {
      for (let attempt = 1; attempt <= 2; attempt += 1) {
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
          setWakeNotice(null);
          setSession(res.data);
          const nextParam =
            typeof window !== 'undefined'
              ? new URLSearchParams(window.location.search).get('next')
              : null;
          const safeNext =
            nextParam && nextParam.startsWith('/volunteer') ? nextParam : '/volunteer/dashboard';
          router.push(safeNext);
          return;
        } catch (err) {
          const status = err instanceof ApiError ? err.status : undefined;
          if (attempt === 1 && isWakeableError(status, err)) {
            setWakeNotice('Server abhi so kar jag raha hai, dobara koshish ho rahi hai...');
            continue;
          }
          setWakeNotice(null);
          setServerError(err instanceof ApiError ? err.message : 'Unable to sign in');
          return;
        }
      }
    } finally {
      window.clearTimeout(slowTimer);
    }
  };

  return (
    <AuthShell variant="volunteer">
      <div className="mx-auto w-full max-w-[430px]">
        <div className="mb-4 text-center">
          <h1 className="m-0 text-[clamp(22px,2.4vw,27px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Welcome back
          </h1>
          <p className="mt-1 mb-0 text-[13px] text-[var(--mu)]">
            Sign in to your Volunteer Atlas organization workspace.
          </p>
        </div>

        {wakeNotice && (
          <AlertBanner tone="warning" icon="bi-hourglass-split" className="mb-3.5 py-2">
            {wakeNotice}
          </AlertBanner>
        )}

        {serverError && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3.5 py-2">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <TenantSelector compact value={tenantSlug} onChange={setTenantSlug} />

          <AuthField
            label="Email Address"
            type="email"
            autoComplete="email"
            placeholder="ayesha.khan@comsats-welfare.org"
            requiredMark
            error={errors.email?.message}
            {...register('email')}
          />

          <AuthPasswordField
            label="Password"
            autoComplete="current-password"
            placeholder="Your password"
            requiredMark
            error={errors.password?.message}
            {...register('password')}
          />

          <Button type="submit" disabled={isSubmitting} className="mt-1 w-full py-2.5 text-[14px]">
            {isSubmitting ? (
              <>
                <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              'Sign In'
            )}
          </Button>
        </form>

        <div className="my-3.5 flex items-center gap-3 text-[12px] text-[var(--mu)]">
          <span className="h-px flex-1 bg-[var(--bd)]" />
          <span>or</span>
          <span className="h-px flex-1 bg-[var(--bd)]" />
        </div>

        <a
          href={`/api/v1/auth/oauth/google?tenant=${encodeURIComponent(tenantSlug)}${
            nextPath ? `&next=${encodeURIComponent(nextPath)}` : ''
          }`}
          className="flex w-full items-center justify-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] py-2 text-[13.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
        >
          <i className="bi bi-google text-[var(--ac-text)]" aria-hidden="true" />
          <span>Continue with Google</span>
        </a>

        <p className="mt-4 mb-0 text-center text-[13px] text-[var(--mu)]">
          New to Volunteer Atlas?{' '}
          <Link
            href="/volunteer/register"
            className="font-semibold text-[var(--ac-text)] no-underline hover:underline"
          >
            Create Account
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
