'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { AuthField, AuthPasswordField, AuthSelectField } from '@/components/auth/auth-field';
import { AuthShell } from '@/components/auth/auth-shell';
import { AlertBanner } from '@/components/clean-pro';
import { useAuth, usePlatformStatus } from '@/components/providers';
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

const orgRegisterSchema = z
  .object({
    orgName: z.string().trim().min(2, 'Organization name is required').max(150),
    orgType: z.enum(['NGO', 'Society', 'Institute', 'Other']),
    city: z.string().trim().min(2, 'City is required').max(100),
    phone: z.string().trim().min(5, 'Phone is required').max(30),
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

function buildOrgRegistrationPayload(values: OrgRegisterValues) {
  return {
    orgName: values.orgName,
    orgType: values.orgType,
    city: values.city,
    country: 'Pakistan',
    officialEmail: values.applicantEmail,
    phone: values.phone,
    website: '',
    description: `${values.orgName} registered via Volunteer Atlas.`,
    plannedEventTypes: 'Community Events',
    firstPlannedEvent: 'Upcoming Volunteer Drive',
    expectedVolunteers: 25,
    applicantName: values.applicantName,
    applicantEmail: values.applicantEmail,
    password: values.password,
    honeypot: values.honeypot,
  };
}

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
    alreadySubmitted?: boolean;
  } | null>(null);
  const [regError, setRegError] = useState<string | null>(null);
  const [regNotice, setRegNotice] = useState<string | null>(null);
  const [googleDraftLoading, setGoogleDraftLoading] = useState(false);

  // Silently wake up Render free-tier API when user lands on /admin/login
  useEffect(() => {
    void fetch('/api/v1/platform/status', { cache: 'no-store' }).catch(() => undefined);
  }, []);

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
    setRegNotice(null);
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
    setRegNotice(null);
    const payload = JSON.stringify(buildOrgRegistrationPayload(values));

    for (let attempt = 0; attempt < 2; attempt += 1) {
      try {
        const res = await apiFetch<{
          data: { slug: string; alreadySubmitted?: boolean };
        }>('/org-registrations', {
          method: 'POST',
          skipAuthRefresh: true,
          body: payload,
        });
        setRegNotice(null);
        setSubmittedInfo({
          slug: res.data.slug,
          email: values.applicantEmail,
          alreadySubmitted: res.data.alreadySubmitted === true,
        });
        return;
      } catch (err) {
        const isWakeupTimeout =
          err instanceof ApiError && (err.status === 504 || err.status === 502);
        if (isWakeupTimeout && attempt === 0) {
          setRegNotice('Server abhi so kar jag raha hai, dobara koshish ho rahi hai...');
          continue;
        }
        setRegNotice(null);
        setRegError(err instanceof ApiError ? err.message : 'Unable to submit registration');
        return;
      }
    }
  };

  const handleGoogleRegister = async () => {
    setRegError(null);
    setRegNotice(null);
    const valid = await regForm.trigger(['orgName', 'orgType', 'city', 'phone', 'applicantEmail']);
    if (!valid) {
      setRegError(
        'Please fill Organization Name, Type, City, Phone, and Email before continuing with Google.'
      );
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
          country: 'Pakistan',
          officialEmail: values.applicantEmail,
          phone: values.phone,
          website: '',
          description: `${values.orgName} registered via Volunteer Atlas.`,
          plannedEventTypes: 'Community Events',
          firstPlannedEvent: 'Upcoming Volunteer Drive',
          expectedVolunteers: 25,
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
      cardClassName={activeTab === 'register' ? 'max-w-[1140px]' : undefined}
    >
      <div
        className={
          activeTab === 'register' ? 'mx-auto w-full max-w-[540px]' : 'mx-auto w-full max-w-[430px]'
        }
      >
        <div className="mb-3 text-center">
          <div className="mb-1.5 flex justify-center">
            <Badge variant="primary" className="gap-1.5 px-2.5 py-0.5 tracking-wide uppercase">
              <i className="bi bi-building-lock" aria-hidden="true" />
              Organization Portal
            </Badge>
          </div>
          <h1 className="m-0 text-[clamp(22px,2.3vw,26px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Admin
          </h1>
          <p className="mt-0.5 mb-0 text-[12.5px] leading-snug text-[var(--mu)]">
            {activeTab === 'signin'
              ? 'Sign in to manage your organization events, volunteers, and certificates.'
              : 'Register your organization for review. You will be notified by email once approved.'}
          </p>

          <div
            role="tablist"
            aria-label="Admin authentication mode"
            className="mx-auto mt-2.5 grid max-w-[290px] grid-cols-2 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-1"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'signin'}
              onClick={() => switchTab('signin')}
              className={`h-9 cursor-pointer rounded-[7px] border text-[13px] font-semibold transition-colors ${
                activeTab === 'signin'
                  ? 'border-[var(--bd)] bg-[var(--sf)] text-[var(--tx)] shadow-xs'
                  : 'border-transparent text-[var(--mu)] hover:text-[var(--tx)]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'register'}
              onClick={() => switchTab('register')}
              className={`h-9 cursor-pointer rounded-[7px] border text-[13px] font-semibold transition-colors ${
                activeTab === 'register'
                  ? 'border-[var(--bd)] bg-[var(--sf)] text-[var(--tx)] shadow-xs'
                  : 'border-transparent text-[var(--mu)] hover:text-[var(--tx)]'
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

              <label className="flex cursor-pointer items-center gap-2 text-[12px] font-medium text-[var(--mu)] select-none">
                <input
                  type="checkbox"
                  checked={pendingOrgMode}
                  onChange={(e) => setPendingOrgMode(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-[var(--bd)] accent-[var(--ac)]"
                />
                <span>Check pending or rejected application</span>
              </label>

              <AuthField
                compact
                label="Username or Email"
                type="text"
                autoComplete="username"
                placeholder="admin_cui"
                requiredMark
                error={loginForm.formState.errors.username?.message}
                {...loginForm.register('username')}
              />

              <AuthPasswordField
                compact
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
                className="mt-1 h-10 w-full text-[13.5px]"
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
                  className="h-10 w-full justify-center gap-2 text-[13px]"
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
                className="mb-2.5 py-2 text-[12px]"
              >
                Platform Read-Only Mode is active. New organization registrations are temporarily
                paused.
              </AlertBanner>
            )}

            {verifyState === 'loading' && (
              <AlertBanner
                tone="info"
                icon="bi-hourglass-split"
                className="mb-2.5 py-2 text-[12px]"
              >
                Verifying your email address...
              </AlertBanner>
            )}
            {verifyState === 'verified' && verifyMsg && (
              <AlertBanner
                tone="success"
                icon="bi-check-circle"
                className="mb-2.5 py-2 text-[12px]"
              >
                {verifyMsg}
              </AlertBanner>
            )}
            {verifyState === 'error' && verifyMsg && (
              <AlertBanner
                tone="danger"
                icon="bi-exclamation-triangle"
                className="mb-2.5 py-2 text-[12px]"
              >
                {verifyMsg}
              </AlertBanner>
            )}

            {regNotice && (
              <AlertBanner
                tone="info"
                icon="bi-hourglass-split"
                className="mb-2.5 py-2 text-[12px]"
              >
                {regNotice}
              </AlertBanner>
            )}

            {regError && (
              <AlertBanner
                tone="danger"
                icon="bi-exclamation-triangle"
                className="mb-2.5 py-2 text-[12px]"
              >
                {regError}
              </AlertBanner>
            )}

            {submittedInfo ? (
              <div className="space-y-3 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-6 text-center">
                <i className="bi bi-envelope-check text-[32px] text-[var(--ac-text)]" />
                <h2 className="m-0 text-[18px] font-semibold text-[var(--tx)]">
                  {submittedInfo.viaGoogle
                    ? 'Organization Request Submitted'
                    : submittedInfo.alreadySubmitted
                      ? 'Already Submitted'
                      : 'Check Your Email'}
                </h2>
                <p className="m-0 text-[13px] leading-relaxed text-[var(--mu)]">
                  {submittedInfo.viaGoogle ? (
                    <>
                      Your Google account is verified and <strong>{submittedInfo.orgName}</strong>{' '}
                      is now pending approval. You can check status using the Sign in tab.
                    </>
                  ) : submittedInfo.alreadySubmitted ? (
                    <>
                      Already submitted — verification email check karein (
                      <strong>{submittedInfo.email}</strong>).
                    </>
                  ) : (
                    <>
                      We sent a 24-hour verification link to <strong>{submittedInfo.email}</strong>.
                      Click it to send your request for review.
                    </>
                  )}
                </p>
                <div className="pt-2">
                  <Button
                    type="button"
                    onClick={() => switchTab('signin')}
                    className="h-10 px-6 text-[13.5px]"
                  >
                    Go to Sign in
                  </Button>
                </div>
              </div>
            ) : (
              <form onSubmit={regForm.handleSubmit(onRegisterSubmit)} className="space-y-2.5">
                <input
                  type="text"
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  className="hidden"
                  {...regForm.register('honeypot')}
                />

                <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
                  <AuthField
                    compact
                    label="Organization Name"
                    placeholder="Edhi Youth Wing"
                    requiredMark
                    error={regForm.formState.errors.orgName?.message}
                    {...regForm.register('orgName')}
                  />
                  <AuthSelectField
                    compact
                    label="Organization Type"
                    requiredMark
                    error={regForm.formState.errors.orgType?.message}
                    {...regForm.register('orgType')}
                  >
                    <option value="NGO">NGO</option>
                    <option value="Society">Society</option>
                    <option value="Institute">Institute</option>
                    <option value="Other">Other</option>
                  </AuthSelectField>
                </div>

                <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
                  <AuthField
                    compact
                    label="City"
                    placeholder="Islamabad"
                    requiredMark
                    error={regForm.formState.errors.city?.message}
                    {...regForm.register('city')}
                  />
                  <AuthField
                    compact
                    label="Phone"
                    placeholder="+92 300 0000000"
                    requiredMark
                    error={regForm.formState.errors.phone?.message}
                    {...regForm.register('phone')}
                  />
                </div>

                <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
                  <AuthField
                    compact
                    label="Your Full Name"
                    placeholder="Sara Ahmed"
                    requiredMark
                    error={regForm.formState.errors.applicantName?.message}
                    {...regForm.register('applicantName')}
                  />
                  <AuthField
                    compact
                    label="Email"
                    type="email"
                    placeholder="sara@org.org"
                    requiredMark
                    error={regForm.formState.errors.applicantEmail?.message}
                    {...regForm.register('applicantEmail')}
                  />
                </div>

                <div className="grid grid-cols-1 items-start gap-2.5 sm:grid-cols-2">
                  <AuthPasswordField
                    compact
                    label="Password"
                    placeholder="Min 8 chars (letter + number)"
                    requiredMark
                    error={regForm.formState.errors.password?.message}
                    {...regForm.register('password')}
                  />
                  <AuthPasswordField
                    compact
                    label="Confirm Password"
                    placeholder="Re-enter password"
                    requiredMark
                    error={regForm.formState.errors.confirmPassword?.message}
                    {...regForm.register('confirmPassword')}
                  />
                </div>

                <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
                  <Button
                    type="submit"
                    disabled={regForm.formState.isSubmitting || isReadOnly}
                    className="h-10 w-full text-[13.5px]"
                  >
                    {regForm.formState.isSubmitting ? (
                      <>
                        <i className="bi bi-arrow-repeat animate-spin" aria-hidden="true" />
                        <span>Submitting...</span>
                      </>
                    ) : (
                      <>
                        <i className="bi bi-building-check" aria-hidden="true" />
                        <span>Submit for review</span>
                      </>
                    )}
                  </Button>

                  <Button
                    type="button"
                    variant="outline"
                    disabled={googleDraftLoading || isReadOnly}
                    onClick={() => void handleGoogleRegister()}
                    className="h-10 w-full justify-center gap-2 text-[13px]"
                  >
                    <GoogleIcon />
                    <span>{googleDraftLoading ? 'Redirecting...' : 'Continue with Google'}</span>
                  </Button>
                </div>
              </form>
            )}
          </>
        )}

        <div className="my-3 h-px w-full bg-[var(--bd)]" />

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

export default function AdminLoginPage() {
  return (
    <Suspense fallback={<div className="min-h-dvh bg-[var(--bg)]" />}>
      <AdminPortalContent />
    </Suspense>
  );
}
