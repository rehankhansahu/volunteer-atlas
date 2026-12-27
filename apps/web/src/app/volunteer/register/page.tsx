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

const registerSchema = z
  .object({
    name: z.string().trim().min(2, 'Full name is required'),
    email: z.string().trim().email('Valid email is required'),
    phone: z.string().trim().min(5, 'Phone number is required'),
    department: z.string().trim().min(2, 'Department is required'),
    password: z.string().min(6, 'Minimum 6 characters required'),
    passwordConfirmation: z.string().min(6, 'Please confirm your password'),
  })
  .refine((data) => data.password === data.passwordConfirmation, {
    message: 'Passwords do not match',
    path: ['passwordConfirmation'],
  });

type RegisterFormValues = z.infer<typeof registerSchema>;

export default function VolunteerRegisterPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [serverError, setServerError] = useState<string | null>(null);
  const [wakeNotice, setWakeNotice] = useState<string | null>(null);

  useEffect(() => {
    warmupApiPing();
  }, []);

  const handleGoogleSignup = () => {
    if (!tenantSlug.trim()) {
      setServerError('Please select an organization before continuing with Google.');
      return;
    }
    setServerError(null);
    window.location.href = `/api/v1/auth/oauth/google?tenant=${encodeURIComponent(tenantSlug)}`;
  };

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterFormValues) => {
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
          }>('/auth/register', {
            method: 'POST',
            tenantSlug,
            skipAuthRefresh: true,
            body: JSON.stringify({
              tenantSlug,
              name: values.name,
              email: values.email,
              phone: values.phone,
              department: values.department,
              password: values.password,
            }),
          });
          setWakeNotice(null);
          setSession(res.data);
          router.push('/volunteer/dashboard');
          return;
        } catch (err) {
          const status = err instanceof ApiError ? err.status : undefined;
          if (attempt === 1 && isWakeableError(status, err)) {
            setWakeNotice('Server abhi so kar jag raha hai, dobara koshish ho rahi hai...');
            continue;
          }
          setWakeNotice(null);
          setServerError(err instanceof ApiError ? err.message : 'Registration failed');
          return;
        }
      }
    } finally {
      window.clearTimeout(slowTimer);
    }
  };

  return (
    <AuthShell variant="volunteer">
      <div className="mx-auto w-full max-w-[490px]">
        <div className="mb-3.5 text-center">
          <h1 className="m-0 text-[clamp(21px,2.3vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Create your account
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
            Join an organization community on Volunteer Atlas.
          </p>
        </div>

        {wakeNotice && (
          <AlertBanner tone="warning" icon="bi-hourglass-split" className="mb-3 py-2 text-[12.5px]">
            {wakeNotice}
          </AlertBanner>
        )}

        {serverError && (
          <AlertBanner
            tone="danger"
            icon="bi-exclamation-triangle"
            className="mb-3 py-2 text-[12.5px]"
          >
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-2.5">
          <TenantSelector compact value={tenantSlug} onChange={setTenantSlug} />

          <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <AuthField
              compact
              label="Full Name"
              type="text"
              autoComplete="name"
              placeholder="John Doe"
              requiredMark
              error={errors.name?.message}
              {...register('name')}
            />
            <AuthField
              compact
              label="Department"
              type="text"
              placeholder="e.g. Computer Science"
              requiredMark
              error={errors.department?.message}
              {...register('department')}
            />
          </div>

          <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <AuthField
              compact
              label="Email Address"
              type="email"
              autoComplete="email"
              placeholder="john@example.com"
              requiredMark
              error={errors.email?.message}
              {...register('email')}
            />
            <AuthField
              compact
              label="Phone Number"
              type="text"
              autoComplete="tel"
              placeholder="+92 300 0000000"
              requiredMark
              error={errors.phone?.message}
              {...register('phone')}
            />
          </div>

          <div className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
            <AuthPasswordField
              compact
              label="Password"
              autoComplete="new-password"
              placeholder="Min. 6 characters"
              requiredMark
              error={errors.password?.message}
              {...register('password')}
            />
            <AuthPasswordField
              compact
              label="Confirm Password"
              autoComplete="new-password"
              placeholder="Repeat password"
              requiredMark
              error={errors.passwordConfirmation?.message}
              {...register('passwordConfirmation')}
            />
          </div>

          <Button type="submit" disabled={isSubmitting} className="mt-1 w-full py-2 text-[14px]">
            {isSubmitting ? (
              <>
                <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                <span>Creating Account...</span>
              </>
            ) : (
              'Create Account'
            )}
          </Button>
        </form>

        <div className="my-2.5 flex items-center gap-3 text-[11.5px] text-[var(--mu)]">
          <div className="h-px flex-1 bg-[var(--bd)]" />
          <span>or</span>
          <div className="h-px flex-1 bg-[var(--bd)]" />
        </div>

        <button
          type="button"
          onClick={handleGoogleSignup}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-4 py-2 text-[13.5px] font-medium text-[var(--tx)] transition-colors hover:border-[var(--ac)] hover:bg-[var(--ac-tint)] hover:text-[var(--ac-text)]"
        >
          <i className="bi bi-google text-[14px]" aria-hidden="true" />
          <span>Continue with Google</span>
        </button>

        <p className="mt-2.5 mb-0 text-center text-[12.5px] text-[var(--mu)]">
          Already have an account?{' '}
          <Link
            href="/volunteer/login"
            className="font-semibold text-[var(--ac-text)] no-underline hover:underline"
          >
            Sign in
          </Link>
        </p>
      </div>
    </AuthShell>
  );
}
