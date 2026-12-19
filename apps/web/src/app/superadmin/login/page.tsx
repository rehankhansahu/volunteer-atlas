'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

const superAdminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required'),
  password: z.string().min(1, 'Password is required'),
});

type SuperAdminLoginValues = z.infer<typeof superAdminLoginSchema>;

export default function SuperAdminLoginPage() {
  const router = useRouter();
  const { setSession } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SuperAdminLoginValues>({
    resolver: zodResolver(superAdminLoginSchema),
  });

  const onSubmit = async (values: SuperAdminLoginValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{
        data: { accessToken: string; user: AuthUser; tenant: TenantItem };
      }>('/auth/superadmin/login', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          username: values.username,
          password: values.password,
        }),
      });
      if (res.data.user.role !== 'SUPER_ADMIN') {
        setServerError('Credentials sahi nahi hain.');
        return;
      }
      setSession(res.data);
      router.push('/admin/super/tenants');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Credentials sahi nahi hain.');
    }
  };

  return (
    <AuthShell variant="superadmin" hideAdminLink>
      <div className="mx-auto w-full max-w-[400px]">
        <div className="mb-5 text-center">
          <div className="mb-2 flex justify-center">
            <Badge variant="danger" className="gap-1.5 px-2.5 py-0.5 uppercase">
              <i className="bi bi-shield-lock-fill" aria-hidden="true" />
              Platform SuperAdmin
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(22px,2.4vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Platform Sign In
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
            Restricted platform governance access.
          </p>
        </div>

        {isReadOnly && (
          <AlertBanner tone="warning" icon="bi-lock-fill" className="mb-3.5 py-2 text-[12px]">
            Platform Read-Only mode mein hai.
          </AlertBanner>
        )}

        {serverError && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3.5 py-2">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3.5">
          <AuthField
            label="Username"
            type="text"
            autoComplete="username"
            placeholder="Username"
            requiredMark
            error={errors.username?.message}
            {...register('username')}
          />

          <AuthPasswordField
            label="Password"
            autoComplete="current-password"
            placeholder="Password"
            requiredMark
            error={errors.password?.message}
            {...register('password')}
          />

          <Button type="submit" disabled={isSubmitting} className="mt-1 w-full py-2.5 text-[14px]">
            {isSubmitting ? (
              <>
                <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                <span>Verifying...</span>
              </>
            ) : (
              <>
                <i className="bi bi-key" aria-hidden="true" />
                <span>Sign in</span>
              </>
            )}
          </Button>
        </form>
      </div>
    </AuthShell>
  );
}
