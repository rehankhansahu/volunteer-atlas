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
      <div className="mx-auto w-full max-w-[440px]">
        <div className="mb-5 text-center">
          <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-[12px] border border-[var(--ac-border)] bg-[var(--ac-tint)] text-[20px] text-[var(--ac-text)]">
            <i className="bi bi-patch-check-fill" aria-hidden="true" />
          </div>
          <h1 className="m-0 text-[clamp(22px,2.4vw,27px)] leading-tight font-bold tracking-[-0.025em] text-[var(--tx)]">
            Certificate Verification
          </h1>
          <p className="mt-1.5 mb-0 text-[13px] leading-relaxed text-[var(--mu)]">
            Enter the unique code printed on any Volunteer Atlas PDF certificate (or scan its QR
            code) to confirm authenticity across participating organizations.
          </p>
        </div>

        <VerifyLookupForm variant="underline" />

        <div className="mt-5 rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] px-3.5 py-2.5 text-[12px] text-[var(--mu)]">
          <strong className="font-semibold text-[var(--tx)]">Code format:</strong>{' '}
          <code className="font-mono text-[var(--ac-text)]">VA-ORG-XXXXXX</code> &mdash; zero login
          required, instant public check.
        </div>
      </div>
    </AuthShell>
  );
}
