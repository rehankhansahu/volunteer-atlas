'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth } from '@/components/providers';
import { TenantSelector } from '@/components/tenant-selector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [pendingOrgMode, setPendingOrgMode] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
  });

  const effectiveTenant = pendingOrgMode ? '__pending__' : tenantSlug;

  const onSubmit = async (values: AdminLoginValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{
        data: { accessToken: string; user: AuthUser; tenant: TenantItem };
      }>('/auth/login', {
        method: 'POST',
        tenantSlug: effectiveTenant,
        skipAuthRefresh: true,
        body: JSON.stringify({
          tenantSlug: effectiveTenant,
          identifier: values.username,
          password: values.password,
        }),
      });
      if (res.data.user.role === 'VOLUNTEER') {
        setServerError('Volunteer accounts cannot access the Admin Portal.');
        return;
      }
      setSession(res.data);
      if (res.data.tenant.status && res.data.tenant.status !== 'ACTIVE') {
        router.push('/admin/registration-status');
        return;
      }
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext = nextParam && nextParam.startsWith('/admin') ? nextParam : '/admin/dashboard';
      router.push(safeNext);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Invalid admin credentials');
    }
  };

  return (
    <AuthShell variant="admin" hideAdminLink>
      <div className="mx-auto w-full max-w-[430px]">
        <div className="mb-4 text-center">
          <div className="mb-2 flex justify-center">
            <Badge variant="danger" className="gap-1.5 px-2.5 py-0.5 uppercase">
              <i className="bi bi-shield-fill-check" aria-hidden="true" />
              Organization / Super Admin
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(22px,2.4vw,27px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Admin Login
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
            Organization Admin &amp; SuperAdmin access — authorized personnel only.
          </p>
        </div>

        {serverError && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3.5 py-2">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          {!pendingOrgMode && (
            <TenantSelector compact value={tenantSlug} onChange={setTenantSlug} />
          )}

          <label className="flex cursor-pointer items-center gap-2 text-[12px] text-[var(--mu)] select-none">
            <input
              type="checkbox"
              checked={pendingOrgMode}
              onChange={(e) => setPendingOrgMode(e.target.checked)}
              className="h-3.5 w-3.5 rounded border-[var(--bd)] accent-[var(--ac)]"
            />
            <span>Check pending or rejected application</span>
          </label>

          <AuthField
            label="Username or Email"
            type="text"
            autoComplete="username"
            placeholder="admin_cui"
            requiredMark
            error={errors.username?.message}
            {...register('username')}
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
              <>
                <i className="bi bi-shield-lock" aria-hidden="true" />
                <span>Login as Admin</span>
              </>
            )}
          </Button>
        </form>

        <div className="my-3.5 h-px w-full bg-[var(--bd)]" />

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--mu)]">
          <Link
            href="/admin/register"
            className="font-semibold text-[var(--ac-text)] no-underline hover:underline"
          >
            Register your organization
          </Link>
          <span aria-hidden="true">&middot;</span>
          <Link
            href="/volunteer/login"
            className="font-medium text-[var(--ac-text)] no-underline hover:underline"
          >
            Volunteer Sign In
          </Link>
          <span aria-hidden="true">&middot;</span>
          <Link href="/" className="text-[var(--mu)] no-underline hover:text-[var(--tx)]">
            &larr; Back to Home
          </Link>
        </div>
      </div>
    </AuthShell>
  );
}
