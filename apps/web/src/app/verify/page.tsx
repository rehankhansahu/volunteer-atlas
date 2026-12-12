import type { Metadata } from 'next';
import { PublicNav } from '@/components/layouts/public-nav';
import { Card, CardBody } from '@/components/ui/card';
import { VerifyLookupForm } from '@/components/verify-lookup-form';

export const metadata: Metadata = {
  title: 'Verify Certificate',
  description: 'Publicly verify Volunteer Atlas participation certificates by certificate code.',
};

export default function VerifyIndexPage() {
  return (
    <div className="min-h-screen bg-[var(--bg-base)] text-[var(--text-primary)]">
      <PublicNav />
      <main className="mx-auto max-w-[720px] px-4 py-12">
        <Card className="overflow-hidden">
          <CardBody className="p-7 md:p-9">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] bg-[var(--accent-light)] text-[24px] text-[var(--accent)]">
              <i className="bi bi-patch-check-fill" />
            </div>
            <h1 className="mb-1.5 text-[24px] font-bold text-[var(--text-primary)]">
              Certificate Verification
            </h1>
            <p className="mb-6 text-[14px] text-[var(--text-sub)]">
              Enter the unique certificate code printed on any Volunteer Atlas PDF certificate (or
              scan its QR code) to verify authenticity across participating organizations.
            </p>
            <VerifyLookupForm />
          </CardBody>
        </Card>
      </main>
    </div>
  );
}
