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

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

export default function AdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
  });

  const onSubmit = async (values: AdminLoginValues) => {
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
          identifier: values.username,
          password: values.password,
        }),
      });
      if (res.data.user.role === 'VOLUNTEER') {
        setServerError('Volunteer accounts cannot access the Admin Portal.');
        return;
      }
      setSession(res.data);
      router.push('/admin/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Invalid admin credentials');
    }
  };

  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <PublicNav hideAdminLink />
      <div className="flex min-h-[calc(100vh-56px)] items-center justify-center px-4 py-10">
        <div className="w-full max-w-[400px] rounded-[14px] border border-[var(--border)] bg-[var(--bg-card)] px-9 py-10 text-center shadow-sm">
          <div className="mx-auto mb-4 flex h-[52px] w-[52px] items-center justify-center rounded-[12px] border border-[#ef4444]/20 bg-[#ef4444]/10 text-[22px] text-[#ef4444]">
            <i className="bi bi-shield-lock-fill" />
          </div>

          <div className="mb-3 inline-flex items-center gap-1.5 rounded-full border border-[#ef4444]/20 bg-[#ef4444]/10 px-3.5 py-1 text-[11.5px] font-bold tracking-[0.8px] text-[#ef4444] uppercase">
            <i className="bi bi-shield-fill-check" />
            <span>Organization / Super Admin</span>
          </div>

          <h1 className="mb-1 text-[22px] font-bold text-[var(--text-primary)]">Admin Login</h1>
          <p className="mb-7 text-[13.5px] text-[var(--text-muted)]">
            Restricted area — authorized personnel only.
          </p>

          {serverError && (
            <div className="mb-5 rounded-[8px] border border-[#ef4444]/25 bg-[#ef4444]/10 px-4 py-3 text-left text-[13.5px] text-[#ef4444]">
              {serverError}
            </div>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-left">
            <TenantSelector value={tenantSlug} onChange={setTenantSlug} />

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--text-sub)]">
                Username or Email
              </label>
              <Input type="text" placeholder="admin_cui" {...register('username')} />
              {errors.username && (
                <p className="mt-1 text-[12px] text-[#ef4444]">{errors.username.message}</p>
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
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-[8px] border-0 bg-[#ef4444] py-2.5 text-[15px] font-semibold text-white transition-colors hover:bg-[#dc2626] disabled:opacity-60"
            >
              <i className="bi bi-shield-lock" />
              <span>{isSubmitting ? 'Signing in...' : 'Login as Admin'}</span>
            </button>
          </form>

          <hr className="my-5 border-[var(--border)]" />
          <div className="text-center text-[13px] text-[var(--text-muted)]">
            <Link href="/" className="text-[var(--accent)] no-underline hover:underline">
              &larr; Back to Home
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
