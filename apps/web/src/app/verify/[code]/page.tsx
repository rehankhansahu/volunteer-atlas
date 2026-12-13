import type { Metadata } from 'next';
import Link from 'next/link';
import { AuthShell } from '@/components/auth/auth-shell';
import { Badge } from '@/components/ui/badge';
import { VerifyLookupForm } from '@/components/verify-lookup-form';
import type { CertificateVerificationResult } from '@/lib/types';
import { formatDate } from '@/lib/utils';

export const dynamic = 'force-dynamic';

async function fetchVerification(code: string): Promise<CertificateVerificationResult | null> {
  try {
    const rawBase =
      process.env.API_INTERNAL_URL || process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';
    const apiOrigin = rawBase.replace(/\/api\/v1\/?$/, '').replace(/\/+$/, '');
    const res = await fetch(
      `${apiOrigin}/api/v1/certificates/verify/${encodeURIComponent(code.trim())}`,
      { cache: 'no-store' }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as { data?: CertificateVerificationResult };
    return json.data ?? null;
  } catch {
    return null;
  }
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ code: string }>;
}): Promise<Metadata> {
  const { code } = await params;
  const decoded = decodeURIComponent(code).toUpperCase();
  return {
    title: `Verify ${decoded}`,
    description: `Authenticity verification record for Volunteer Atlas certificate ${decoded}.`,
  };
}

export default async function VerifyCertificateCodePage({
  params,
}: {
  params: Promise<{ code: string }>;
}) {
  const { code } = await params;
  const decodedCode = decodeURIComponent(code).trim().toUpperCase();
  const record = await fetchVerification(decodedCode);

  return (
    <AuthShell variant="verify" cardClassName="max-w-[980px]">
      <div className="mx-auto w-full max-w-[500px] space-y-3.5">
        {record ? (
          <div className="rounded-[12px] border border-[var(--ok-border)] bg-[var(--sf)] p-4">
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--bd)] pb-3">
              <div className="flex items-center gap-2.5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[var(--ok-border)] bg-[var(--ok-tint)] text-[19px] text-[var(--ok-text)]">
                  <i className="bi bi-patch-check-fill" aria-hidden="true" />
                </div>
                <div>
                  <Badge variant="success" className="uppercase">
                    Verified Certificate
                  </Badge>
                  <h1 className="mt-0.5 mb-0 text-[18px] leading-snug font-bold text-[var(--tx)]">
                    {record.volunteerName}
                  </h1>
                </div>
              </div>
              <span className="rounded-[7px] border border-[var(--bd)] bg-[var(--bg)] px-2.5 py-1 font-mono text-[12px] font-semibold text-[var(--ac-text)]">
                {record.certificateCode}
              </span>
            </div>

            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div className="rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2">
                <div className="text-[10.5px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                  Issuing Organization
                </div>
                <div className="mt-0.5 text-[13.5px] font-semibold text-[var(--tx)]">
                  {record.organizationName}
                </div>
              </div>
              <div className="rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2">
                <div className="text-[10.5px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                  Volunteer Department
                </div>
                <div className="mt-0.5 text-[13.5px] font-semibold text-[var(--tx)]">
                  {record.volunteerDepartment || 'General'}
                </div>
              </div>
              <div className="rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2 sm:col-span-2">
                <div className="text-[10.5px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                  Event Name
                </div>
                <div className="mt-0.5 text-[14px] font-semibold text-[var(--tx)]">
                  {record.eventName}
                </div>
              </div>
              <div className="rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2">
                <div className="text-[10.5px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                  Venue
                </div>
                <div className="mt-0.5 text-[13px] text-[var(--tx)]">{record.venue}</div>
              </div>
              <div className="rounded-[9px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-2">
                <div className="text-[10.5px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                  Event &amp; Issue Dates
                </div>
                <div className="mt-0.5 text-[12.5px] text-[var(--mu)]">
                  Event: {formatDate(record.eventDate)} &bull; Issued:{' '}
                  {formatDate(record.issueDate)}
                </div>
              </div>
            </div>
          </div>
        ) : (
          <div className="rounded-[12px] border border-[var(--err-border)] bg-[var(--sf)] p-5 text-center">
            <div className="mx-auto mb-2.5 flex h-11 w-11 items-center justify-center rounded-[11px] border border-[var(--err-border)] bg-[var(--err-tint)] text-[20px] text-[var(--err-text)]">
              <i className="bi bi-x-octagon-fill" aria-hidden="true" />
            </div>
            <h1 className="mb-1 text-[20px] font-bold text-[var(--tx)]">Certificate Not Found</h1>
            <p className="mb-3.5 text-[13px] text-[var(--mu)]">
              No active Volunteer Atlas certificate matched code{' '}
              <code className="font-mono font-semibold text-[var(--err-text)]">{decodedCode}</code>.
            </p>
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3.5 py-1.5 text-[12.5px] font-medium text-[var(--tx)] no-underline transition-colors hover:border-[var(--ac)] hover:text-[var(--ac-text)]"
            >
              <i className="bi bi-house" aria-hidden="true" />
              Back to Home
            </Link>
          </div>
        )}

        <div className="border-t border-[var(--bd)] pt-3">
          <h2 className="mb-1.5 text-[13px] font-semibold text-[var(--tx)]">
            Verify Another Certificate
          </h2>
          <VerifyLookupForm variant="underline" compact initialCode={decodedCode} />
        </div>
      </div>
    </AuthShell>
  );
}
