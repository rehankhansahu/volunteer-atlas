'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser } from '@/lib/types';

const completeProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Full name is required (min 2 chars)').max(100),
  phone: z
    .string()
    .trim()
    .min(5, 'Valid phone number is required')
    .max(30)
    .regex(/^[+0-9()\-\s]{5,30}$/, 'Valid phone number is required'),
  department: z.string().trim().min(2, 'Department is required (min 2 chars)').max(100),
});

type CompleteProfileValues = z.infer<typeof completeProfileSchema>;

export default function VolunteerCompleteProfilePage() {
  const router = useRouter();
  const { user, tenant, accessToken, isLoading, setSession, logout } = useAuth();
  const { isReadOnly } = usePlatformStatus();
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (isLoading) return;
    if (!user) {
      router.replace('/volunteer/login');
      return;
    }
    if (user.role !== 'VOLUNTEER') {
      router.replace('/admin/dashboard');
      return;
    }
    if (user.profileCompleted !== false) {
      router.replace('/volunteer/dashboard');
    }
  }, [isLoading, user, router]);

  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<CompleteProfileValues>({
    resolver: zodResolver(completeProfileSchema),
    defaultValues: {
      fullName: user?.name ?? '',
      phone: user?.phone ?? '',
      department: user?.department ?? '',
    },
  });

  useEffect(() => {
    if (user) {
      reset({
        fullName: user.name ?? '',
        phone: user.phone ?? '',
        department: user.department ?? '',
      });
    }
  }, [user, reset]);

  const onSubmit = async (values: CompleteProfileValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ data: { user: AuthUser } }>('/auth/complete-profile', {
        method: 'PATCH',
        body: JSON.stringify(values),
      });
      if (accessToken && tenant) {
        setSession({ accessToken, user: res.data.user, tenant });
      }
      const nextParam =
        typeof window !== 'undefined'
          ? new URLSearchParams(window.location.search).get('next')
          : null;
      const safeNext =
        nextParam && !nextParam.startsWith('//') && nextParam.startsWith('/volunteer')
          ? nextParam
          : '/volunteer/dashboard';
      router.replace(safeNext);
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Unable to save profile');
    }
  };

  return (
    <AuthShell variant="volunteer">
      <div className="mx-auto w-full max-w-[440px]">
        <div className="mb-3.5 text-center">
          <h1 className="m-0 text-[clamp(21px,2.3vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Complete your profile
          </h1>
          <p className="mt-1 mb-0 text-[12.5px] text-[var(--mu)]">
            Google se aap ka naam aur email mil gaya hai. Bas kuch aur details chahiye.
          </p>
        </div>

        {serverError && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3 py-2">
            {serverError}
          </AlertBanner>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-3">
          {tenant && (
            <div className="space-y-1">
              <label
                htmlFor="cp-org"
                className="block text-[12.5px] font-semibold text-[var(--tx)]"
              >
                Organization
              </label>
              <input
                id="cp-org"
                type="text"
                readOnly
                value={tenant.name}
                className="w-full cursor-not-allowed rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-[13.5px] text-[var(--mu)]"
              />
            </div>
          )}

          <div className="space-y-1">
            <label
              htmlFor="cp-email"
              className="block text-[12.5px] font-semibold text-[var(--tx)]"
            >
              Email
            </label>
            <input
              id="cp-email"
              type="email"
              readOnly
              value={user?.email ?? ''}
              className="w-full cursor-not-allowed rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 text-[13.5px] text-[var(--mu)]"
            />
          </div>

          <AuthField
            compact
            label="Full Name"
            placeholder="Your full name"
            requiredMark
            error={errors.fullName?.message}
            {...register('fullName')}
          />

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <AuthField
              compact
              label="Phone"
              type="tel"
              placeholder="+92 300 1234567"
              requiredMark
              error={errors.phone?.message}
              {...register('phone')}
            />
            <AuthField
              compact
              label="Department"
              placeholder="Computer Science"
              requiredMark
              error={errors.department?.message}
              {...register('department')}
            />
          </div>

          <Button
            type="submit"
            disabled={isReadOnly || isSubmitting}
            className="mt-1 w-full py-2 text-[14px]"
          >
            {isSubmitting ? 'Saving...' : 'Continue'}
          </Button>
        </form>

        <div className="mt-3 text-center">
          <button
            type="button"
            onClick={async () => {
              await logout();
              router.replace('/volunteer/login');
            }}
            className="cursor-pointer border-0 bg-transparent text-[12.5px] font-medium text-[var(--mu)] hover:text-[var(--tx)]"
          >
            Use a different account &rarr;
          </button>
        </div>
      </div>
    </AuthShell>
  );
}
