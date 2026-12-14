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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

type AdminLoginMode = 'admin' | 'superadmin';

const SUPERADMIN_ROOT_TENANT = 'comsats-welfare';
const READONLY_STORAGE_KEY = 'va_superadmin_readonly';

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [loginMode, setLoginMode] = useState<AdminLoginMode>('admin');
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const modeParam = new URLSearchParams(window.location.search).get('mode');
    if (modeParam === 'superadmin') {
      setLoginMode('superadmin');
    }
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
  });

  const isSuperMode = loginMode === 'superadmin';
  const activeTenantSlug = isSuperMode ? SUPERADMIN_ROOT_TENANT : tenantSlug;

  const switchMode = (nextMode: AdminLoginMode) => {
    setLoginMode(nextMode);
    setServerError(null);
  };

  const onSubmit = async (values: AdminLoginValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{
        data: { accessToken: string; user: AuthUser; tenant: TenantItem };
      }>('/auth/login', {
        method: 'POST',
        tenantSlug: activeTenantSlug,
        skipAuthRefresh: true,
        body: JSON.stringify({
          tenantSlug: activeTenantSlug,
          identifier: values.username,
          password: values.password,
        }),
      });
      if (res.data.user.role === 'VOLUNTEER') {
        setServerError('Volunteer accounts cannot access the Admin Portal.');
        return;
      }
      if (isSuperMode && res.data.user.role !== 'SUPER_ADMIN') {
        setServerError(
          'This account is an Organization Admin. Please switch to the Organization Admin tab.'
        );
        return;
      }
      if (typeof window !== 'undefined') {
        try {
          if (isSuperMode && readOnlyMode) {
            window.sessionStorage.setItem(READONLY_STORAGE_KEY, '1');
          } else {
            window.sessionStorage.removeItem(READONLY_STORAGE_KEY);
          }
        } catch {
          // ignore storage errors
        }
      }
      setSession(res.data);
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const defaultRoute = isSuperMode ? '/admin/super/tenants' : '/admin/dashboard';
      const safeNext = nextParam && nextParam.startsWith('/admin') ? nextParam : defaultRoute;
      router.push(safeNext);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Invalid admin credentials');
    }
  };

  return (
    <AuthShell variant={isSuperMode ? 'superadmin' : 'admin'} hideAdminLink>
      <div className="mx-auto w-full max-w-[430px]">
        <div
          role="tablist"
          aria-label="Admin portal role"
          className="mb-3 grid grid-cols-2 gap-1 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-1"
        >
          <button
            type="button"
            role="tab"
            aria-selected={!isSuperMode}
            onClick={() => switchMode('admin')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[12.5px] font-semibold transition-all ${
              !isSuperMode
                ? 'bg-[var(--sf)] text-[var(--tx)] shadow-xs'
                : 'text-[var(--mu)] hover:text-[var(--tx)]'
            }`}
          >
            <i className="bi bi-building-gear" aria-hidden="true" />
            <span>Organization Admin</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={isSuperMode}
            onClick={() => switchMode('superadmin')}
            className={`flex cursor-pointer items-center justify-center gap-1.5 rounded-[7px] px-3 py-1.5 text-[12.5px] font-semibold transition-all ${
              isSuperMode
                ? 'bg-[var(--sf)] text-[var(--ac-text)] shadow-xs'
                : 'text-[var(--mu)] hover:text-[var(--tx)]'
            }`}
          >
            <i className="bi bi-shield-lock-fill" aria-hidden="true" />
            <span>SuperAdmin</span>
          </button>
        </div>

        <div className="mb-3 text-center">
          <div className="mb-1.5 flex justify-center">
            <Badge
              variant={isSuperMode ? 'primary' : 'danger'}
              className="gap-1.5 px-2.5 py-0.5 uppercase"
            >
              <i
                className={`bi ${isSuperMode ? 'bi-shield-lock-fill' : 'bi-shield-fill-check'}`}
                aria-hidden="true"
              />
              {isSuperMode ? 'Platform SuperAdmin' : 'Organization Admin'}
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(21px,2.2vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            {isSuperMode ? 'SuperAdmin Login' : 'Organization Admin Login'}
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
            {isSuperMode
              ? 'Platform-wide tenant management, audit logs, and read-only governance.'
              : 'Manage events, volunteer applications, attendance, and certificates.'}
          </p>
        </div>

        {serverError && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3 py-2">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          {isSuperMode ? (
            <div className="space-y-1">
              <div className="flex items-center justify-between text-[12.5px] font-medium text-[var(--tx)]">
                <label htmlFor="superadmin-root-org">Root Organization</label>
                <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--mu)]">
                  <i className="bi bi-lock" aria-hidden="true" />
                  Read-Only
                </span>
              </div>
              <input
                id="superadmin-root-org"
                type="text"
                readOnly
                aria-readonly="true"
                value="comsats-welfare (Platform Root)"
                className="w-full cursor-not-allowed rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-[13.5px] text-[var(--mu)]"
              />
            </div>
          ) : (
            <TenantSelector compact value={tenantSlug} onChange={setTenantSlug} />
          )}

          <AuthField
            label="Username or Email"
            type="text"
            autoComplete="username"
            placeholder={isSuperMode ? 'superadmin_cui' : 'admin_cui'}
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

          {isSuperMode && (
            <label className="flex cursor-pointer items-center gap-2 text-[12.5px] text-[var(--mu)] select-none">
              <input
                type="checkbox"
                checked={readOnlyMode}
                onChange={(e) => setReadOnlyMode(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-[var(--bd)] accent-[var(--ac)]"
              />
              <span>Enable Read-Only Inspection Mode (safe audit view)</span>
            </label>
          )}

          <Button type="submit" disabled={isSubmitting} className="mt-1 w-full py-2 text-[14px]">
            {isSubmitting ? (
              <>
                <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                <span>Signing in...</span>
              </>
            ) : (
              <>
                <i
                  className={`bi ${isSuperMode ? 'bi-shield-lock-fill' : 'bi-shield-lock'}`}
                  aria-hidden="true"
                />
                <span>{isSuperMode ? 'Login as SuperAdmin' : 'Login as Admin'}</span>
              </>
            )}
          </Button>
        </form>

        <div className="my-3.5 h-px w-full bg-[var(--bd)]" />

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12.5px] text-[var(--mu)]">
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
