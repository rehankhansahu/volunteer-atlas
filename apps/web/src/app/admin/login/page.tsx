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
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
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
    <div className="flex min-h-screen flex-col text-[var(--tx)]">
      <PublicNav hideAdminLink />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <SpotlightCard spotlight={false} className="w-full max-w-[410px] px-8 py-9 text-center">
          <div className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--err-border)] bg-[var(--err-soft)] text-[22px] text-[var(--err)]">
            <i className="bi bi-shield-lock-fill" />
          </div>

          <div className="mb-3">
            <Badge variant="danger" className="gap-1.5 px-3 py-1 uppercase">
              <i className="bi bi-shield-fill-check" />
              Organization / Super Admin
            </Badge>
          </div>

          <h1 className="mb-1 text-[24px] font-bold text-[var(--tx)]">Admin Login</h1>
          <p className="mb-6 text-[13.5px] text-[var(--mu)]">
            Restricted area — authorized personnel only.
          </p>

          {serverError && (
            <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-5 text-left">
              {serverError}
            </AlertBanner>
          )}

          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4 text-left">
            <TenantSelector value={tenantSlug} onChange={setTenantSlug} />

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                Username or Email
              </label>
              <Input type="text" placeholder="admin_cui" {...register('username')} />
              {errors.username && (
                <p className="mt-1 text-[12px] text-[var(--err)]">{errors.username.message}</p>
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
              <i className="bi bi-shield-lock" />
              <span>{isSubmitting ? 'Signing in...' : 'Login as Admin'}</span>
            </Button>
          </form>

          <hr className="my-5 border-[var(--bd)]" />
          <div className="text-center text-[13px] text-[var(--mu)]">
            <Link href="/" className="text-[var(--ac)] no-underline hover:underline">
              &larr; Back to Home
            </Link>
          </div>
        </SpotlightCard>
      </div>
      <PublicFooter />
    </div>
  );
}
