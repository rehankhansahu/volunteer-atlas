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

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<RegisterFormValues>({
    resolver: zodResolver(registerSchema),
  });

  const onSubmit = async (values: RegisterFormValues) => {
    setServerError(null);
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
      setSession(res.data);
      router.push('/volunteer/dashboard');
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Registration failed');
    }
  };

  return (
    <div className="flex min-h-screen flex-col text-[var(--tx)]">
      <PublicNav />
      <div className="flex flex-1 items-center justify-center px-4 py-10">
        <SpotlightCard spotlight={false} className="w-full max-w-[520px] px-8 py-9">
          <div className="mb-4 flex h-11 w-11 items-center justify-center rounded-[10px] border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[20px] text-[var(--ac)]">
            <i className="bi bi-person-plus" />
          </div>
          <h1 className="mb-1 text-[24px] font-bold text-[var(--tx)]">Create your account</h1>
          <p className="mb-6 text-[14px] text-[var(--mu)]">
            Join Volunteer Atlas — a smart multi-tenant volunteer community.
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
                Full Name <span className="text-[var(--err)]">*</span>
              </label>
              <Input type="text" placeholder="John Doe" {...register('name')} />
              {errors.name && (
                <p className="mt-1 text-[12px] text-[var(--err)]">{errors.name.message}</p>
              )}
            </div>

            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                Email Address <span className="text-[var(--err)]">*</span>
              </label>
              <Input type="email" placeholder="john@example.com" {...register('email')} />
              {errors.email && (
                <p className="mt-1 text-[12px] text-[var(--err)]">{errors.email.message}</p>
              )}
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                  Phone Number <span className="text-[var(--err)]">*</span>
                </label>
                <Input type="text" placeholder="+92 300 0000000" {...register('phone')} />
                {errors.phone && (
                  <p className="mt-1 text-[12px] text-[var(--err)]">{errors.phone.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                  Department <span className="text-[var(--err)]">*</span>
                </label>
                <Input
                  type="text"
                  placeholder="e.g. Computer Science"
                  {...register('department')}
                />
                {errors.department && (
                  <p className="mt-1 text-[12px] text-[var(--err)]">{errors.department.message}</p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                  Password <span className="text-[var(--err)]">*</span>
                </label>
                <Input type="password" placeholder="Min. 6 characters" {...register('password')} />
                {errors.password && (
                  <p className="mt-1 text-[12px] text-[var(--err)]">{errors.password.message}</p>
                )}
              </div>
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[var(--mu)]">
                  Confirm Password <span className="text-[var(--err)]">*</span>
                </label>
                <Input
                  type="password"
                  placeholder="Repeat password"
                  {...register('passwordConfirmation')}
                />
                {errors.passwordConfirmation && (
                  <p className="mt-1 text-[12px] text-[var(--err)]">
                    {errors.passwordConfirmation.message}
                  </p>
                )}
              </div>
            </div>

            <Button type="submit" disabled={isSubmitting} className="w-full py-2.5 text-[15px]">
              {isSubmitting ? 'Creating Account...' : 'Create Account'}
            </Button>
          </form>

          <hr className="my-5 border-[var(--bd)]" />
          <div className="text-center text-[13.5px] text-[var(--mu)]">
            Already have an account?{' '}
            <Link
              href="/volunteer/login"
              className="font-medium text-[var(--ac)] no-underline hover:underline"
            >
              Sign in
            </Link>
          </div>
        </SpotlightCard>
      </div>
      <PublicFooter />
    </div>
  );
}
