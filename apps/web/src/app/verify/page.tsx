import type { Metadata } from 'next';
import { PublicFooter, PublicNav } from '@/components/layouts/public-nav';
import { Card, CardBody } from '@/components/ui/card';
import { VerifyLookupForm } from '@/components/verify-lookup-form';

export const metadata: Metadata = {
  title: 'Verify Certificate',
  description: 'Publicly verify Volunteer Atlas participation certificates by certificate code.',
};

export default function VerifyIndexPage() {
  return (
    <div className="flex min-h-screen flex-col text-[var(--tx)]">
      <PublicNav />
      <main className="mx-auto w-full max-w-[720px] flex-1 px-5 py-12">
        <Card spotlight={false} className="overflow-hidden">
          <CardBody className="p-7 md:p-9">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-[12px] border border-[var(--ac-border)] bg-[var(--ac-soft)] text-[22px] text-[var(--ac)]">
              <i className="bi bi-patch-check-fill" />
            </div>
            <h1 className="mb-2 text-[26px] font-bold text-[var(--tx)]">
              Certificate Verification
            </h1>
            <p className="mb-6 text-[14.5px] text-[var(--mu)]">
              Enter the unique certificate code printed on any Volunteer Atlas PDF certificate (or
              scan its QR code) to verify authenticity across participating organizations.
            </p>
            <VerifyLookupForm />
          </CardBody>
        </Card>
      </main>
      <PublicFooter />
    </div>
  );
}
