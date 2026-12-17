'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth, usePlatformStatus } from '@/components/providers';
import { TenantSelector } from '@/components/tenant-selector';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/input';
import { ApiError, apiFetch } from '@/lib/api';
import type { AuthUser, TenantItem } from '@/lib/types';

const adminLoginSchema = z.object({
  username: z.string().trim().min(1, 'Username or email is required'),
  password: z.string().min(1, 'Password is required'),
});

type AdminLoginValues = z.infer<typeof adminLoginSchema>;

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

function GoogleIcon() {
  return <i className="bi bi-google text-[14px] text-[var(--ac-text)]" aria-hidden="true" />;
}

function AdminPortalContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setSession } = useAuth();
  const { isReadOnly } = usePlatformStatus();

  const initialTab = searchParams.get('tab') === 'register' ? 'register' : 'signin';
  const [activeTab, setActiveTab] = useState<'signin' | 'register'>(initialTab);

  // Sign-in state
  const [tenantSlug, setTenantSlug] = useState('comsats-welfare');
  const [pendingOrgMode, setPendingOrgMode] = useState(false);
  const [loginError, setLoginError] = useState<string | null>(null);

  // Register state
  const [verifyState, setVerifyState] = useState<'idle' | 'loading' | 'verified' | 'error'>('idle');
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [submittedInfo, setSubmittedInfo] = useState<{
    slug: string;
    email?: string;
    viaGoogle?: boolean;
    orgName?: string;
  } | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [googleDraftLoading, setGoogleDraftLoading] = useState(false);

  useEffect(() => {
    const tabParam = searchParams.get('tab');
    setActiveTab(tabParam === 'register' ? 'register' : 'signin');

    const googleRegistered = searchParams.get('googleRegistered');
    const orgName = searchParams.get('org');
    const slug = searchParams.get('slug');
    const googleError = searchParams.get('googleError');

    if (googleRegistered === '1' && orgName) {
      setSubmittedInfo({ slug: slug ?? '', orgName, viaGoogle: true });
    }
    if (googleError) {
      setRegError(googleError);
    }

    const token = searchParams.get('verify');
    if (token) {
      setActiveTab('register');
      setVerifyState('loading');
      void apiFetch<{ data: { orgName: string; status: string } }>(
        `/org-registrations/verify-email?token=${encodeURIComponent(token)}`,
        { skipAuthRefresh: true }
      )
        .then((res) => {
          setVerifyState('verified');
          setVerifyMsg(
            `Email verified for "${res.data.orgName}". Your organization request is now pending platform review.`
          );
        })
        .catch((err) => {
          setVerifyState('error');
          setVerifyMsg(
            err instanceof ApiError ? err.message : 'Verification link is invalid or expired.'
          );
        });
    }
  }, [searchParams]);

  const switchTab = (tab: 'signin' | 'register') => {
    setActiveTab(tab);
    setLoginError(null);
    setRegError(null);
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'register') {
      params.set('tab', 'register');
    } else {
      params.delete('tab');
    }
    const qs = params.toString();
    router.replace(qs ? `/admin/login?${qs}` : '/admin/login', { scroll: false });
  };

  const loginForm = useForm<AdminLoginValues>({
    resolver: zodResolver(adminLoginSchema),
  });

  const regForm = useForm<OrgRegisterValues>({
    resolver: zodResolver(orgRegisterSchema),
    defaultValues: {
      orgType: 'NGO',
      country: 'Pakistan',
      expectedVolunteers: 25,
    },
  });

  const effectiveTenant = pendingOrgMode ? '__pending__' : tenantSlug;

  const onSignInSubmit = async (values: AdminLoginValues) => {
    setLoginError(null);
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
          portal: 'admin',
        }),
      });
      if (res.data.user.role !== 'TENANT_ADMIN') {
        setLoginError('Credentials is organization ke liye sahi nahi hain.');
        return;
      }
      setSession(res.data);
      if (res.data.tenant.status && res.data.tenant.status !== 'ACTIVE') {
        router.push('/admin/registration-status');
        return;
      }
      const nextParam = searchParams.get('next');
      const safeNext = nextParam && nextParam.startsWith('/admin') ? nextParam : '/admin/dashboard';
      router.push(safeNext);
    } catch (err) {
      setLoginError(
        err instanceof ApiError
          ? err.message
          : 'Credentials is organization ke liye sahi nahi hain.'
      );
    }
  };

  const handleGoogleSignIn = () => {
    if (!tenantSlug) {
      setLoginError('Please select an active organization first.');
      return;
    }
    const nextParam = searchParams.get('next');
    const safeNext = nextParam && nextParam.startsWith('/admin') ? nextParam : '/admin/dashboard';
    const qs = new URLSearchParams({
      mode: 'admin_login',
      tenant: tenantSlug,
      next: safeNext,
    });
    window.location.href = `/api/v1/auth/oauth/google?${qs.toString()}`;
  };

  const onRegisterSubmit = async (values: OrgRegisterValues) => {
    setRegError(null);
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
      setRegError(err instanceof ApiError ? err.message : 'Unable to submit registration');
    }
  };

  const handleGoogleRegister = async () => {
    setRegError(null);
    const valid = await regForm.trigger([
      'orgName',
      'orgType',
      'city',
      'country',
      'officialEmail',
      'phone',
      'plannedEventTypes',
      'firstPlannedEvent',
      'expectedVolunteers',
      'description',
    ]);
    if (!valid) {
      setRegError('Please fill all required organization details before continuing with Google.');
      return;
    }
    const values = regForm.getValues();
    setGoogleDraftLoading(true);
    try {
      const res = await apiFetch<{ data: { draftId: string } }>('/org-registrations/google-draft', {
        method: 'POST',
        skipAuthRefresh: true,
        body: JSON.stringify({
          orgName: values.orgName,
          orgType: values.orgType,
          city: values.city,
          country: values.country,
          officialEmail: values.officialEmail,
          phone: values.phone,
          website: values.website?.trim() || '',
          description: values.description,
          plannedEventTypes: values.plannedEventTypes,
          firstPlannedEvent: values.firstPlannedEvent,
          expectedVolunteers: Number(values.expectedVolunteers),
          applicantName: values.applicantName?.trim() || undefined,
          honeypot: values.honeypot,
        }),
      });
      const qs = new URLSearchParams({
        mode: 'admin_register',
        draftId: res.data.draftId,
      });
      window.location.href = `/api/v1/auth/oauth/google?${qs.toString()}`;
    } catch (err) {
      setGoogleDraftLoading(false);
      setRegError(err instanceof ApiError ? err.message : 'Unable to start Google registration');
    }
  };

  return (
    <AuthShell
      variant="admin"
      hideAdminLink
      cardClassName={activeTab === 'register' ? 'max-w-[1180px]' : undefined}
      contentClassName={activeTab === 'register' ? 'lg:py-3.5' : undefined}
    >
      <div
        className={
          activeTab === 'register' ? 'mx-auto w-full max-w-[600px]' : 'mx-auto w-full max-w-[430px]'
        }
      >
        <div className="mb-3 text-center">
          <div className="mb-1.5 flex justify-center">
            <Badge variant="primary" className="gap-1.5 px-2.5 py-0.5 uppercase">
              <i className="bi bi-building-lock" aria-hidden="true" />
              Organization Portal
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(22px,2.3vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Admin
          </h1>
          <div
            role="tablist"
            aria-label="Admin authentication mode"
            className="mx-auto mt-2.5 grid max-w-[280px] grid-cols-2 rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] p-0.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signin'}
              onClick={() => switchTab('signin')}
              className={`cursor-pointer rounded-[7px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                activeTab === 'signin'
                  ? 'bg-[var(--sf)] text-[var(--tx)] shadow-xs'
                  : 'text-[var(--mu)] hover:text-[var(--tx)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'register'}
              onClick={() => switchTab('register')}
              className={`cursor-pointer rounded-[7px] px-3 py-1.5 text-[12.5px] font-semibold transition-colors ${
                activeTab === 'register'
                  ? 'bg-[var(--sf)] text-[var(--tx)] shadow-xs'
                  : 'text-[var(--mu)] hover:text-[var(--tx)]'
              }`}
            >
              Register
            </button>
          </div>
        </div>

        {activeTab === 'signin' ? (
          <>
            {loginError && (
              <AlertBanner tone="danger" icon="bi-exclamation-triangle" className="mb-3 py-2">
                {loginError}
              </AlertBanner>
            )}

            <form onSubmit={loginForm.handleSubmit(onSignInSubmit)} className="space-y-2.5">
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
                error={loginForm.formState.errors.username?.message}
                {...loginForm.register('username')}
              />

              <AuthPasswordField
                label="Password"
                autoComplete="current-password"
                placeholder="Your password"
                requiredMark
                error={loginForm.formState.errors.password?.message}
                {...loginForm.register('password')}
              />

              <Button
                type="submit"
                disabled={loginForm.formState.isSubmitting}
                className="mt-1 w-full py-2 text-[14px]"
              >
                {loginForm.formState.isSubmitting ? (
                  <>
                    <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                    <span>Signing in...</span>
                  </>
                ) : (
                  <>
                    <i className="bi bi-shield-lock" aria-hidden="true" />
                    <span>Sign in</span>
                  </>
                )}
              </Button>
            </form>

            {!pendingOrgMode && (
              <>
                <div className="my-2.5 flex items-center gap-3">
                  <div className="h-px flex-1 bg-[var(--bd)]" />
                  <span className="text-[11px] font-medium text-[var(--mu)] uppercase">or</span>
                  <div className="h-px flex-1 bg-[var(--bd)]" />
                </div>

                <Button
                  type="button"
                  variant="outline"
                  onClick={handleGoogleSignIn}
                  className="w-full justify-center gap-2 py-2 text-[13px]"
                >
                  <GoogleIcon />
                  <span>Continue with Google</span>
                </Button>
              </>
            )}
          </>
        ) : (
          <>
            {isReadOnly && (
              <AlertBanner
                tone="warning"
                icon="bi-shield-exclamation"
                className="mb-2 py-1.5 text-[12px]"
              >
                Platform Read-Only Mode is active. New organization registrations are temporarily
                paused.
              </AlertBanner>
            )}

            {verifyState === 'loading' && (
              <AlertBanner
                tone="info"
                icon="bi-hourglass-split"
                className="mb-2 py-1.5 text-[12px]"
              >
                Verifying your email address...
              </AlertBanner>
            )}
            {verifyState === 'verified' && verifyMsg && (
              <AlertBanner
                tone="success"
                icon="bi-check-circle"
                className="mb-2 py-1.5 text-[12px]"
              >
                {verifyMsg}
              </AlertBanner>
            )}
            {verifyState === 'error' && verifyMsg && (
              <AlertBanner
                tone="danger"
                icon="bi-exclamation-triangle"
                className="mb-2 py-1.5 text-[12px]"
              >
                {verifyMsg}
              </AlertBanner>
            )}

            {regError && (
              <AlertBanner
                tone="danger"
                icon="bi-exclamation-triangle"
                className="mb-2 py-1.5 text-[12px]"
              >
                {regError}
              </AlertBanner>
            )}

            {submittedInfo ? (
              <div className="space-y-3 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-4 text-center">
                <i className="bi bi-envelope-check text-[28px] text-[var(--ac-text)]" />
                <h2 className="m-0 text-[16px] font-semibold text-[var(--tx)]">
                  {submittedInfo.viaGoogle ? 'Organization Request Submitted' : 'Check Your Email'}
                </h2>
                <p className="m-0 text-[12.5px] text-[var(--mu)]">
                  {submittedInfo.viaGoogle ? (
                    <>
                      Your Google account is verified and <strong>{submittedInfo.orgName}</strong>{' '}
                      is now pending approval. You can check status using the Sign in tab.
                    </>
                  ) : (
                    <>
                      We sent a 24-hour verification link to <strong>{submittedInfo.email}</strong>.
                      Click it to send your request for review.
                    </>
                  )}
                </p>
                <div className="pt-1">
                  <Button
                    type="button"
                    onClick={() => switchTab('signin')}
                    className="px-4 py-1.5 text-[13px]"
                  >
                    Go to Sign in
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={regForm.handleSubmit(onRegisterSubmit)} className="space-y-1.5">
                <div className="rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 text-center text-[11.5px] font-medium text-[var(--ac-text)]">
                  Main ek nayi organization register karwana chahta hoon
                </div>

                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                  {...regForm.register('honeypot')}
                />

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <AuthField
                    label="Organization Name"
                    placeholder="Edhi Youth Wing"
                    requiredMark
                    error={regForm.formState.errors.orgName?.message}
                    {...regForm.register('orgName')}
                  />
                  <div>
                    <label
                      htmlFor="orgType"
                      className="mb-1 block text-[11.5px] font-medium text-[var(--mu)]"
                    >
                      Type <span className="text-[var(--err-text)]">*</span>
                    </label>
                    <Select
                      id="orgType"
                      className="px-2.5 py-[6.5px] text-[13px]"
                      {...regForm.register('orgType')}
                    >
                      <option value="NGO">NGO</option>
                      <option value="Society">Society</option>
                      <option value="Institute">Institute</option>
                      <option value="Other">Other</option>
                    </Select>
                  </div>
                  <AuthField
                    label="Official Email"
                    type="email"
                    placeholder="info@org.org"
                    requiredMark
                    error={regForm.formState.errors.officialEmail?.message}
                    {...regForm.register('officialEmail')}
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-4">
                  <AuthField
                    label="City"
                    placeholder="Islamabad"
                    requiredMark
                    error={regForm.formState.errors.city?.message}
                    {...regForm.register('city')}
                  />
                  <AuthField
                    label="Country"
                    placeholder="Pakistan"
                    requiredMark
                    error={regForm.formState.errors.country?.message}
                    {...regForm.register('country')}
                  />
                  <AuthField
                    label="Phone"
                    placeholder="+92 300 0000000"
                    requiredMark
                    error={regForm.formState.errors.phone?.message}
                    {...regForm.register('phone')}
                  />
                  <AuthField
                    label="Website (opt)"
                    placeholder="https://org.org"
                    error={regForm.formState.errors.website?.message}
                    {...regForm.register('website')}
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
                  <AuthField
                    label="Planned Event Types"
                    placeholder="Blood drives, workshops"
                    requiredMark
                    error={regForm.formState.errors.plannedEventTypes?.message}
                    {...regForm.register('plannedEventTypes')}
                  />
                  <AuthField
                    label="First Planned Event"
                    placeholder="Campus Relief Camp"
                    requiredMark
                    error={regForm.formState.errors.firstPlannedEvent?.message}
                    {...regForm.register('firstPlannedEvent')}
                  />
                  <AuthField
                    label="Expected Volunteers"
                    type="number"
                    min={1}
                    requiredMark
                    error={regForm.formState.errors.expectedVolunteers?.message}
                    {...regForm.register('expectedVolunteers', { valueAsNumber: true })}
                  />
                </div>

                <AuthField
                  label="Organization Description"
                  placeholder="Briefly describe your mission and volunteer activities..."
                  requiredMark
                  error={regForm.formState.errors.description?.message}
                  {...regForm.register('description')}
                />

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <AuthField
                    label="Your Full Name"
                    placeholder="Sara Ahmed"
                    requiredMark
                    error={regForm.formState.errors.applicantName?.message}
                    {...regForm.register('applicantName')}
                  />
                  <AuthField
                    label="Admin Email"
                    type="email"
                    placeholder="sara@org.org"
                    requiredMark
                    error={regForm.formState.errors.applicantEmail?.message}
                    {...regForm.register('applicantEmail')}
                  />
                </div>

                <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                  <AuthPasswordField
                    label="Password"
                    placeholder="Min 8 chars (letter + number)"
                    requiredMark
                    error={regForm.formState.errors.password?.message}
                    {...regForm.register('password')}
                  />
                  <AuthPasswordField
                    label="Confirm Password"
                    placeholder="Re-enter password"
                    requiredMark
                    error={regForm.formState.errors.confirmPassword?.message}
                    {...regForm.register('confirmPassword')}
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-2">
                  <Button
                    type="submit"
                    disabled={regForm.formState.isSubmitting || isReadOnly}
                    className="w-full py-1.5 text-[13px]"
                  >
                    {regForm.formState.isSubmitting ? (
                      <>
                        <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-building-check" aria-hidden="true" />
                        <span>Submit Registration</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={googleDraftLoading || isReadOnly}
                    onClick={handleGoogleRegister}
                    className="w-full justify-center gap-2 py-1.5 text-[12.5px]"
                  >
                    <GoogleIcon />
                    <span>{googleDraftLoading ? 'Redirecting...' : 'Continue with Google'}</span>
                  </Button>
                </div>
              </form>
            )}
          </>
        )}

        <div className="my-2.5 h-px w-full bg-[var(--bd)]" />

        <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-[12px] text-[var(--mu)]">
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

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--bg)]" />}>
      <AdminPortalContent />
    </Suspense>
  );
}
