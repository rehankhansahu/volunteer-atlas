import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicNav } from '@/components/layouts/public-nav';
import { Card, CardBody } from '@/components/ui/card';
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
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <PublicNav />
      <main className="mx-auto max-w-[760px] px-4 py-10">
        {record ? (
          <Card className="mb-6 border-[#10b981]/35">
            <CardBody className="p-7 md:p-8">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#10b981]/15 text-[24px] text-[#10b981]">
                    <i className="bi bi-patch-check-fill" />
                  </div>
                  <div>
                    <span className="inline-block rounded-full bg-[#10b981]/15 px-2.5 py-0.5 text-[11px] font-semibold tracking-wide text-[#10b981] uppercase">
                      Verified Certificate
                    </span>
                    <h1 className="mt-1 mb-0 text-[22px] font-bold text-[var(--text-primary)]">
                      {record.volunteerName}
                    </h1>
                  </div>
                </div>
                <span className="rounded-[7px] border border-[var(--border)] bg-[var(--bg-portal-base)] px-3 py-1.5 font-mono text-[13px] font-semibold text-[var(--accent)]">
                  {record.certificateCode}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Issuing Organization
                  </div>
                  <div className="mt-1 text-[14.5px] font-semibold text-[var(--text-primary)]">
                    {record.organizationName}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Volunteer Department
                  </div>
                  <div className="mt-1 text-[14.5px] font-semibold text-[var(--text-primary)]">
                    {record.volunteerDepartment || 'General'}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-3.5 sm:col-span-2">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Event Name
                  </div>
                  <div className="mt-1 text-[15px] font-semibold text-[var(--text-primary)]">
                    {record.eventName}
                  </div>
                </div>
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Venue
                  </div>
                  <div className="mt-1 text-[14px] text-[var(--text-sub)]">{record.venue}</div>
                </div>
                <div className="rounded-[8px] border border-[var(--border)] bg-[var(--bg-portal-base)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--text-muted)] uppercase">
                    Event &amp; Issue Dates
                  </div>
                  <div className="mt-1 text-[14px] text-[var(--text-sub)]">
                    Event: {formatDate(record.eventDate)} &bull; Issued:{' '}
                    {formatDate(record.issueDate)}
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>
        ) : (
          <Card className="mb-6 border-[#ef4444]/35">
            <CardBody className="p-7 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[#ef4444]/15 text-[24px] text-[#ef4444]">
                <i className="bi bi-x-octagon-fill" />
              </div>
              <h1 className="mb-1.5 text-[22px] font-bold text-[var(--text-primary)]">
                Certificate Not Found
              </h1>
              <p className="mb-4 text-[14px] text-[var(--text-sub)]">
                No active Volunteer Atlas certificate matched code{' '}
                <code className="font-mono text-[#ef4444]">{decodedCode}</code>.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-[7px] border border-[var(--border)] px-3.5 py-2 text-[13px] font-medium text-[var(--text-sub)] no-underline hover:border-[var(--accent)] hover:text-[var(--accent)]"
              >
                <i className="bi bi-house" />
                Back to Home
              </Link>
            </CardBody>
          </Card>
        )}

        <Card>
          <CardBody>
            <h2 className="mb-2 text-[15px] font-semibold text-[var(--text-primary)]">
              Verify Another Certificate
            </h2>
            <VerifyLookupForm initialCode={decodedCode} />
          </CardBody>
        </Card>
      </main>
    </div>
  );
}
