import type { Metadata } from 'next';
import { AuthShell } from '@/components/auth/auth-shell';
import { VerifyLookupForm } from '@/components/verify-lookup-form';

export const metadata: Metadata = {
  title: 'Verify Certificate',
  description: 'Publicly verify Volunteer Atlas participation certificates by certificate code.',
};

export default function VerifyIndexPage() {
  return (
    <AuthShell variant="verify">
      <div className="mx-auto w-full max-w-[480px]">
        <div className="mb-6 text-center">
          <div
            className="mx-auto mb-3.5 flex h-12 w-12 items-center justify-center rounded-[13px] border border-[var(--ac-border)] text-[21px] text-white shadow-xs"
            style={{
              background: 'linear-gradient(135deg, var(--ac), var(--ac-hover))',
            }}
          >
            <i className="bi bi-patch-check-fill" aria-hidden="true" />
          </div>
          <h1 className="m-0 text-[clamp(22px,2.4vw,28px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Certificate Verification
          </h1>
          <p className="mt-2 mb-0 text-[13.5px] leading-relaxed text-[var(--mu)]">
            Enter the unique code printed on any Volunteer Atlas PDF certificate (or scan its QR
            code) to confirm authenticity across participating organizations.
          </p>
        </div>

        <VerifyLookupForm />

        <p className="mt-4 mb-0 text-[13px] text-[var(--mu)]">
          Code format:{' '}
          <code className="font-mono font-semibold text-[var(--ac-text)]">VA-ORG-XXXXXX</code>{' '}
          &mdash; zero login required, instant public check.
        </p>
      </div>
    </AuthShell>
  );
}
