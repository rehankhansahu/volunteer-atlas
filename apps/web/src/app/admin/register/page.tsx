'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { usePlatformStatus } from '@/components/providers';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { ApiError, apiFetch } from '@/lib/api';

const orgRegisterSchema = z
  .object({
    orgName: z.string().trim().min(2, 'Organization name is required').max(150),
    orgType: z.enum(['NGO', 'Society', 'Institute', 'Other']),
    city: z.string().trim().min(2, 'City is required').max(100),
    country: z.string().trim().min(2, 'Country is required').max(100),
    officialEmail: z.string().trim().email('Valid official email required').max(255),
    phone: z.string().trim().min(5, 'Phone is required').max(30),
    website: z.string().trim().max(500).optional(),
    description: z.string().trim().min(10, 'Description (min 10 chars) required').max(2000),
    plannedEventTypes: z.string().trim().min(3, 'Planned event types required').max(255),
    firstPlannedEvent: z.string().trim().min(3, 'First planned event required').max(255),
    expectedVolunteers: z.number().int().min(1, 'At least 1').max(100000),
    applicantName: z.string().trim().min(2, 'Your name is required').max(150),
    applicantEmail: z.string().trim().email('Valid email required').max(255),
    password: z
      .string()
      .min(8, 'Min 8 characters')
      .regex(/[A-Za-z]/, 'Include a letter')
      .regex(/[0-9]/, 'Include a number'),
    confirmPassword: z.string().min(1, 'Confirm your password'),
    honeypot: z.string().optional(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    message: 'Passwords do not match',
    path: ['confirmPassword'],
  });

type OrgRegisterValues = z.infer<typeof orgRegisterSchema>;

export default function AdminRegisterPage() {
  const { isReadOnly } = usePlatformStatus();
  const [verifyState, setVerifyState] = useState<'idle' | 'loading' | 'verified' | 'error'>('idle');
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{ slug: string; email: string } | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const token = new URLSearchParams(window.location.search).get('verify');
    if (!token) return;
    setVerifyState('loading');
    void apiFetch<{ data: { orgName: string; status: string } }>(
      `/org-registrations/verify-email?token=${encodeURIComponent(token)}`,
      { skipAuthRefresh: true }
    )
      .then((res) => {
        setVerifyState('verified');
        setVerifyMsg(
          `Email verified for "${res.data.orgName}". Your request is now pending SuperAdmin review.`
        );
      })
      .catch((err) => {
        setVerifyState('error');
        setVerifyMsg(
          err instanceof ApiError ? err.message : 'Verification link is invalid or expired.'
        );
      });
  }, []);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<OrgRegisterValues>({
    resolver: zodResolver(orgRegisterSchema),
    defaultValues: {
      orgType: 'NGO',
      country: 'Pakistan',
      expectedVolunteers: 25,
    },
  });

  const onSubmit = async (values: OrgRegisterValues) => {
    setServerError(null);
    try {
      const res = await apiFetch<{ data: { slug: string } }>('/org-registrations', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          ...values,
          website: values.website?.trim() || '',
        }),
      });
      setSubmittedInfo({ slug: res.data.slug, email: values.applicantEmail });
    } catch (err) {
      setServerError(err instanceof ApiError ? err.message : 'Unable to submit registration');
    }
  };

  return (
    <AuthShell variant="admin" hideAdminLink cardClassName="max-w-[1140px]">
      <div className="mx-auto w-full max-w-[540px]">
        <div className="mb-2.5 text-center">
          <div className="mb-1 flex justify-center">
            <Badge variant="primary" className="gap-1.5 px-2.5 py-0.5 uppercase">
              <i className="bi bi-building-add" aria-hidden="true" />
              Organization Onboarding
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(19px,2vw,23px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Register Your Organization
          </h1>
          <p className="mt-0.5 mb-0 text-[12px] text-[var(--mu)]">
            Submit organization details for email verification &amp; SuperAdmin approval.
          </p>
        </div>

        {verifyState === 'loading' && (
          <AlertBanner tone="info" icon="bi-arrow-repeat" className="mb-3 py-2">
            Verifying your organization email...
          </AlertBanner>
        )}
        {verifyState === 'verified' && verifyMsg && (
          <AlertBanner tone="success" icon="bi-check-circle" className="mb-3 py-2.5">
            <div>{verifyMsg}</div>
            <Link
              href="/admin/login"
              className="mt-1.5 inline-block font-semibold text-[var(--ac-text)] underline"
            >
              Go to Admin Login &rarr;
            </Link>
          </AlertBanner>
        )}
        {verifyState === 'error' && verifyMsg && (
          <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3 py-2">
            {verifyMsg}
          </AlertBanner>
        )}

        {submittedInfo ? (
          <AlertBanner tone="success" icon="bi-envelope-check" className="my-3 py-3">
            <div className="font-semibold">Verification Email Sent!</div>
            <p className="mt-1 mb-0 text-[12.5px]">
              We sent a 24-hour verification link to <strong>{submittedInfo.email}</strong>. Click
              that link to forward your request (<code>{submittedInfo.slug}</code>) to SuperAdmin
              review.
            </p>
          </AlertBanner>
        ) : verifyState !== 'verified' ? (
          <>
            {serverError && (
              <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-2.5 py-1.5">
                {serverError}
              </AlertBanner>
            )}

            <form onSubmit={handleSubmit(onSubmit)} className="space-y-2">
              <input
                type="text"
                tabIndex={-1}
                autoComplete="off"
                aria-hidden="true"
                className="sr-only"
                {...register('honeypot')}
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                <div className="sm:col-span-2">
                  <AuthField
                    label="Organization Name"
                    placeholder="Edhi Youth Chapter"
                    requiredMark
                    error={errors.orgName?.message}
                    {...register('orgName')}
                  />
                </div>
                <div>
                  <label
                    htmlFor="orgType"
                    className="mb-1 block text-[12.5px] font-semibold text-[var(--tx)]"
                  >
                    Type *
                  </label>
                  <select
                    id="orgType"
                    className="w-full rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-2.5 py-2 text-[13.5px] text-[var(--tx)]"
                    {...register('orgType')}
                  >
                    <option value="NGO">NGO</option>
                    <option value="Society">Society</option>
                    <option value="Institute">Institute</option>
                    <option value="Other">Other</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <AuthField
                  label="City"
                  placeholder="Islamabad"
                  requiredMark
                  error={errors.city?.message}
                  {...register('city')}
                />
                <AuthField
                  label="Country"
                  placeholder="Pakistan"
                  requiredMark
                  error={errors.country?.message}
                  {...register('country')}
                />
                <AuthField
                  label="Phone"
                  placeholder="+92 300 0000000"
                  requiredMark
                  error={errors.phone?.message}
                  {...register('phone')}
                />
                <AuthField
                  label="Expected Vols"
                  type="number"
                  requiredMark
                  error={errors.expectedVolunteers?.message}
                  {...register('expectedVolunteers', { valueAsNumber: true })}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <AuthField
                  label="Official Email"
                  type="email"
                  placeholder="contact@org.org"
                  requiredMark
                  error={errors.officialEmail?.message}
                  {...register('officialEmail')}
                />
                <AuthField
                  label="Website (optional)"
                  type="url"
                  placeholder="https://org.example.com"
                  error={errors.website?.message}
                  {...register('website')}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <AuthField
                  label="Planned Event Types"
                  placeholder="Blood drives, tech workshops"
                  requiredMark
                  error={errors.plannedEventTypes?.message}
                  {...register('plannedEventTypes')}
                />
                <AuthField
                  label="First Planned Event"
                  placeholder="Campus Blood Drive 2026"
                  requiredMark
                  error={errors.firstPlannedEvent?.message}
                  {...register('firstPlannedEvent')}
                />
              </div>

              <AuthField
                label="Organization Description"
                placeholder="Brief mission & volunteer activities..."
                requiredMark
                error={errors.description?.message}
                {...register('description')}
              />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <AuthField
                  label="Applicant Name"
                  placeholder="Your full name"
                  requiredMark
                  error={errors.applicantName?.message}
                  {...register('applicantName')}
                />
                <AuthField
                  label="Applicant Email (Login)"
                  type="email"
                  placeholder="admin@org.org"
                  requiredMark
                  error={errors.applicantEmail?.message}
                  {...register('applicantEmail')}
                />
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <AuthPasswordField
                  label="Password"
                  placeholder="Min 8 chars + number"
                  requiredMark
                  error={errors.password?.message}
                  {...register('password')}
                />
                <AuthPasswordField
                  label="Confirm Password"
                  placeholder="Repeat password"
                  requiredMark
                  error={errors.confirmPassword?.message}
                  {...register('confirmPassword')}
                />
              </div>

              <Button
                type="submit"
                disabled={isReadOnly || isSubmitting}
                className="mt-1 w-full py-2 text-[13.5px]"
              >
                <i className="bi bi-send-check" aria-hidden="true" />
                {isSubmitting ? 'Submitting...' : 'Submit Organization Request'}
              </Button>
            </form>
          </>
        ) : null}

        <div className="mt-2.5 h-px w-full bg-[var(--bd)]" />
        <div className="mt-2 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-[var(--mu)]">
          <Link
            href="/admin/login"
            className="font-medium text-[var(--ac-text)] no-underline hover:underline"
          >
            Already registered? Admin Login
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
