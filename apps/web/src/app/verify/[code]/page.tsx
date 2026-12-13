import type { Metadata } from 'next';
import Link from 'next/link';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import { Badge } from '@/components/ui/badge';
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
    <div className="flex min-h-screen flex-col text-[var(--tx)]">
      <PublicNav />
      <main className="mx-auto w-full max-w-[760px] flex-1 px-5 py-10">
        {record ? (
          <Card className="mb-6 border-[var(--ok-border)]">
            <CardBody className="p-7 md:p-8">
              <div className="mb-5 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--bd)] pb-4">
                <div className="flex items-center gap-3">
                  <div className="flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--ok-border)] bg-[var(--ok-soft)] text-[22px] text-[var(--ok)]">
                    <i className="bi bi-patch-check-fill" />
                  </div>
                  <div>
                    <Badge variant="success" className="uppercase">
                      Verified Certificate
                    </Badge>
                    <h1 className="mt-1 mb-0 text-[22px] font-bold text-[var(--tx)]">
                      {record.volunteerName}
                    </h1>
                  </div>
                </div>
                <span className="rounded-[8px] border border-[var(--bd)] bg-[var(--bg)] px-3 py-1.5 font-mono text-[13px] font-semibold text-[var(--ac)]">
                  {record.certificateCode}
                </span>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                    Issuing Organization
                  </div>
                  <div className="mt-1 text-[14.5px] font-semibold text-[var(--tx)]">
                    {record.organizationName}
                  </div>
                </div>
                <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                    Volunteer Department
                  </div>
                  <div className="mt-1 text-[14.5px] font-semibold text-[var(--tx)]">
                    {record.volunteerDepartment || 'General'}
                  </div>
                </div>
                <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5 sm:col-span-2">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                    Event Name
                  </div>
                  <div className="mt-1 text-[15px] font-semibold text-[var(--tx)]">
                    {record.eventName}
                  </div>
                </div>
                <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                    Venue
                  </div>
                  <div className="mt-1 text-[14px] text-[var(--tx)]">{record.venue}</div>
                </div>
                <div className="rounded-[10px] border border-[var(--bd)] bg-[var(--bg)] p-3.5">
                  <div className="text-[11px] font-semibold tracking-wider text-[var(--mu)] uppercase">
                    Event &amp; Issue Dates
                  </div>
                  <div className="mt-1 text-[14px] text-[var(--mu)]">
                    Event: {formatDate(record.eventDate)} &bull; Issued:{' '}
                    {formatDate(record.issueDate)}
                  </div>
                </div>
              </div>
            </CardBody>
          </Card>
        ) : (
          <Card className="mb-6 border-[var(--err-border)]">
            <CardBody className="p-7 text-center">
              <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--err-border)] bg-[var(--err-soft)] text-[22px] text-[var(--err)]">
                <i className="bi bi-x-octagon-fill" />
              </div>
              <h1 className="mb-1.5 text-[22px] font-bold text-[var(--tx)]">
                Certificate Not Found
              </h1>
              <p className="mb-4 text-[14px] text-[var(--mu)]">
                No active Volunteer Atlas certificate matched code{' '}
                <code className="font-mono text-[var(--err)]">{decodedCode}</code>.
              </p>
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 rounded-[8px] border border-[var(--bd)] bg-[var(--sf)] px-3.5 py-2 text-[13px] font-medium text-[var(--tx)] no-underline hover:border-[var(--ac)] hover:text-[var(--ac)]"
              >
                <i className="bi bi-house" />
                Back to Home
              </Link>
            </CardBody>
          </Card>
        )}

        <Card spotlight={false}>
          <CardBody>
            <h2 className="mb-2 text-[15px] font-semibold text-[var(--tx)]">
              Verify Another Certificate
            </h2>
            <VerifyLookupForm initialCode={decodedCode} />
          </CardBody>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
